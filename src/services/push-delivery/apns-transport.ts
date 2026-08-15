import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import {
  connect,
  constants,
  type ClientHttp2Session,
  type IncomingHttpHeaders,
  type OutgoingHttpHeaders,
} from 'node:http2';

import type {
  PushDeliveryMessage,
  PushDeliveryResult,
  PushDeliveryTransport,
} from '../../modules/push-delivery/contracts.js';

const APNS_PRODUCTION_ORIGIN = 'https://api.push.apple.com';
const APNS_DEVELOPMENT_ORIGIN = 'https://api.sandbox.push.apple.com';
const PROVIDER_TOKEN_REUSE_MS = 50 * 60_000;
const MAX_PAYLOAD_BYTES = 4096;

export type ApnsEnvironment = 'development' | 'production';

export type ApnsResponse = {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
};

export interface ApnsHttpClient {
  post(
    origin: string,
    path: string,
    headers: OutgoingHttpHeaders,
    body: string,
  ): Promise<ApnsResponse>;
}

export type ApnsTransportOptions = {
  teamId: string;
  keyId: string;
  bundleId: string;
  privateKey: string;
  environment?: ApnsEnvironment;
  now?: () => Date;
  httpClient?: ApnsHttpClient;
};

type ProviderToken = {
  value: string;
  issuedAtMs: number;
};

const base64UrlJson = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const firstHeader = (
  value: string | string[] | undefined,
): string | undefined => (Array.isArray(value) ? value[0] : value);

const parseReason = (body: string): string | null => {
  if (!body) return null;
  try {
    const parsed = JSON.parse(body) as { reason?: unknown };
    return typeof parsed.reason === 'string' ? parsed.reason : null;
  } catch {
    return null;
  }
};

const INVALID_TOKEN_REASONS = new Set([
  'BadDeviceToken',
  'DeviceTokenNotForTopic',
  'ExpiredToken',
  'Unregistered',
]);

const RETRYABLE_REASONS = new Set([
  'ExpiredProviderToken',
  'IdleTimeout',
  'InternalServerError',
  'ServiceUnavailable',
  'Shutdown',
  'TooManyProviderTokenUpdates',
  'TooManyRequests',
]);

const normalizeReason = (reason: string | null, status: number): string =>
  (reason ?? `http_${status}`)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase();

export class NodeApnsHttpClient implements ApnsHttpClient {
  private session: ClientHttp2Session | null = null;
  private origin: string | null = null;

  async post(
    origin: string,
    path: string,
    headers: OutgoingHttpHeaders,
    body: string,
  ): Promise<ApnsResponse> {
    const session = this.getSession(origin);

    return new Promise<ApnsResponse>((resolve, reject) => {
      const request = session.request({
        [constants.HTTP2_HEADER_METHOD]: 'POST',
        [constants.HTTP2_HEADER_PATH]: path,
        ...headers,
      });
      let responseHeaders: IncomingHttpHeaders = {};
      let responseBody = '';

      request.setEncoding('utf8');
      request.on('response', (incoming) => {
        responseHeaders = incoming;
      });
      request.on('data', (chunk: string) => {
        responseBody += chunk;
      });
      request.on('end', () => {
        const status = responseHeaders[constants.HTTP2_HEADER_STATUS];
        if (typeof status !== 'number') {
          reject(new Error('apns_missing_status'));
          return;
        }
        resolve({ status, headers: responseHeaders, body: responseBody });
      });
      request.on('error', reject);
      request.end(body);
    });
  }

  private getSession(origin: string): ClientHttp2Session {
    if (
      this.session &&
      this.origin === origin &&
      !this.session.closed &&
      !this.session.destroyed
    ) {
      return this.session;
    }

    this.session?.destroy();
    const session = connect(origin);
    this.session = session;
    this.origin = origin;
    session.on('close', () => {
      if (this.session === session) {
        this.session = null;
        this.origin = null;
      }
    });
    session.on('error', () => {
      if (this.session === session) {
        this.session = null;
        this.origin = null;
      }
    });
    return session;
  }
}

export class ApnsPushDeliveryTransport implements PushDeliveryTransport {
  readonly provider = 'apns' as const;
  private readonly privateKey: KeyObject;
  private readonly now: () => Date;
  private readonly httpClient: ApnsHttpClient;
  private readonly origin: string;
  private providerToken: ProviderToken | null = null;

  constructor(private readonly options: ApnsTransportOptions) {
    this.assertConfig(options);
    this.privateKey = createPrivateKey(options.privateKey);
    this.now = options.now ?? (() => new Date());
    this.httpClient = options.httpClient ?? new NodeApnsHttpClient();
    this.origin =
      options.environment === 'development'
        ? APNS_DEVELOPMENT_ORIGIN
        : APNS_PRODUCTION_ORIGIN;
  }

  async send(
    token: string,
    message: PushDeliveryMessage,
  ): Promise<PushDeliveryResult> {
    const payload = JSON.stringify({
      aps: {
        alert: { title: message.title, body: message.body },
        sound: 'default',
      },
      ...(message.destination ? { destination: message.destination } : {}),
    });

    if (Buffer.byteLength(payload, 'utf8') > MAX_PAYLOAD_BYTES) {
      return { status: 'permanent_failure', code: 'payload_too_large' };
    }

    const response = await this.httpClient.post(
      this.origin,
      `/3/device/${encodeURIComponent(token)}`,
      {
        authorization: `bearer ${this.getProviderToken()}`,
        'apns-topic': this.options.bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'content-type': 'application/json',
      },
      payload,
    );

    if (response.status === 200) {
      const providerMessageId = firstHeader(response.headers['apns-id']);
      return providerMessageId
        ? { status: 'delivered', providerMessageId }
        : { status: 'delivered' };
    }

    const reason = parseReason(response.body);
    const code = normalizeReason(reason, response.status);
    if (
      response.status === 410 ||
      (reason && INVALID_TOKEN_REASONS.has(reason))
    ) {
      return { status: 'invalid_token', code };
    }
    if (
      response.status === 429 ||
      response.status >= 500 ||
      (reason && RETRYABLE_REASONS.has(reason))
    ) {
      if (reason === 'ExpiredProviderToken') this.providerToken = null;
      return { status: 'retryable_failure', code };
    }
    return { status: 'permanent_failure', code };
  }

  private getProviderToken(): string {
    const now = this.now();
    const nowMs = now.getTime();
    if (
      this.providerToken &&
      nowMs - this.providerToken.issuedAtMs < PROVIDER_TOKEN_REUSE_MS
    ) {
      return this.providerToken.value;
    }

    const header = base64UrlJson({ alg: 'ES256', kid: this.options.keyId });
    const payload = base64UrlJson({
      iss: this.options.teamId,
      iat: Math.floor(nowMs / 1000),
    });
    const unsigned = `${header}.${payload}`;
    const signature = sign('sha256', Buffer.from(unsigned), {
      key: this.privateKey,
      dsaEncoding: 'ieee-p1363',
    }).toString('base64url');
    const value = `${unsigned}.${signature}`;
    this.providerToken = { value, issuedAtMs: nowMs };
    return value;
  }

  private assertConfig(options: ApnsTransportOptions): void {
    if (!options.teamId.trim() || !options.keyId.trim()) {
      throw new Error('invalid_apns_signing_identity');
    }
    if (!options.bundleId.trim()) throw new Error('invalid_apns_bundle_id');
    if (!options.privateKey.trim()) throw new Error('invalid_apns_private_key');
  }
}
