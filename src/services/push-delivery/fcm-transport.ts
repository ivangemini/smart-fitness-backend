import { createPrivateKey, sign, type KeyObject } from 'node:crypto';

import type {
  PushDeliveryMessage,
  PushDeliveryResult,
  PushDeliveryTransport,
} from '../../modules/push-delivery/contracts.js';

const FIREBASE_MESSAGING_SCOPE =
  'https://www.googleapis.com/auth/firebase.messaging';
const GOOGLE_TOKEN_AUDIENCE = 'https://oauth2.googleapis.com/token';
const TOKEN_REFRESH_SKEW_MS = 60_000;

export type PushHttpResponse = {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
};

export type PushFetch = (
  input: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
  },
) => Promise<PushHttpResponse>;

export interface FcmAccessTokenProvider {
  getAccessToken(): Promise<string>;
}

export type GoogleServiceAccountCredentials = {
  clientEmail: string;
  privateKey: string;
};

export type GoogleServiceAccountTokenProviderOptions = {
  credentials: GoogleServiceAccountCredentials;
  fetchImpl?: PushFetch;
  now?: () => Date;
};

type CachedAccessToken = {
  value: string;
  expiresAtMs: number;
};

const base64UrlJson = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const defaultFetch: PushFetch = async (input, init) => {
  const response = await fetch(input, init);
  return response;
};

const parseJsonSafely = async (
  response: PushHttpResponse,
): Promise<unknown> => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

export class GoogleServiceAccountTokenProvider implements FcmAccessTokenProvider {
  private readonly privateKey: KeyObject;
  private readonly fetchImpl: PushFetch;
  private readonly now: () => Date;
  private cached: CachedAccessToken | null = null;

  constructor(
    private readonly options: GoogleServiceAccountTokenProviderOptions,
  ) {
    if (!options.credentials.clientEmail.trim()) {
      throw new Error('invalid_fcm_service_account_email');
    }
    if (!options.credentials.privateKey.trim()) {
      throw new Error('invalid_fcm_service_account_private_key');
    }
    this.privateKey = createPrivateKey(options.credentials.privateKey);
    this.fetchImpl = options.fetchImpl ?? defaultFetch;
    this.now = options.now ?? (() => new Date());
  }

  async getAccessToken(): Promise<string> {
    const nowMs = this.now().getTime();
    if (
      this.cached &&
      nowMs + TOKEN_REFRESH_SKEW_MS < this.cached.expiresAtMs
    ) {
      return this.cached.value;
    }

    const assertion = this.createAssertion(nowMs);
    const response = await this.fetchImpl(GOOGLE_TOKEN_AUDIENCE, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    const body = await parseJsonSafely(response);
    if (!response.ok || !body || typeof body !== 'object') {
      throw new Error('fcm_access_token_unavailable');
    }

    const { access_token: accessToken, expires_in: expiresIn } = body as Record<
      string,
      unknown
    >;
    if (
      typeof accessToken !== 'string' ||
      !accessToken ||
      typeof expiresIn !== 'number' ||
      !Number.isFinite(expiresIn) ||
      expiresIn <= 0
    ) {
      throw new Error('invalid_fcm_access_token_response');
    }

    this.cached = {
      value: accessToken,
      expiresAtMs: nowMs + expiresIn * 1000,
    };
    return accessToken;
  }

  private createAssertion(nowMs: number): string {
    const issuedAt = Math.floor(nowMs / 1000);
    const header = base64UrlJson({ alg: 'RS256', typ: 'JWT' });
    const payload = base64UrlJson({
      iss: this.options.credentials.clientEmail,
      scope: FIREBASE_MESSAGING_SCOPE,
      aud: GOOGLE_TOKEN_AUDIENCE,
      iat: issuedAt,
      exp: issuedAt + 3600,
    });
    const unsigned = `${header}.${payload}`;
    const signature = sign(
      'RSA-SHA256',
      Buffer.from(unsigned),
      this.privateKey,
    ).toString('base64url');
    return `${unsigned}.${signature}`;
  }
}

export type FcmTransportOptions = {
  projectId: string;
  accessTokenProvider: FcmAccessTokenProvider;
  fetchImpl?: PushFetch;
};

const extractFcmErrorCode = (value: unknown): string | null => {
  if (!value || typeof value !== 'object') return null;
  const error = (value as { error?: unknown }).error;
  if (!error || typeof error !== 'object') return null;
  const errorRecord = error as Record<string, unknown>;
  const details = errorRecord.details;
  if (Array.isArray(details)) {
    for (const detail of details) {
      if (!detail || typeof detail !== 'object') continue;
      const record = detail as Record<string, unknown>;
      if (typeof record.errorCode === 'string') return record.errorCode;
    }
  }
  return typeof errorRecord.status === 'string' ? errorRecord.status : null;
};

const normalizeFcmCode = (code: string | null, status: number): string =>
  (code ?? `http_${status}`)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_');

const RETRYABLE_FCM_CODES = new Set([
  'INTERNAL',
  'QUOTA_EXCEEDED',
  'UNAVAILABLE',
]);

export class FcmPushDeliveryTransport implements PushDeliveryTransport {
  readonly provider = 'fcm' as const;
  private readonly fetchImpl: PushFetch;

  constructor(private readonly options: FcmTransportOptions) {
    if (!options.projectId.trim()) throw new Error('invalid_fcm_project_id');
    this.fetchImpl = options.fetchImpl ?? defaultFetch;
  }

  async send(
    token: string,
    message: PushDeliveryMessage,
  ): Promise<PushDeliveryResult> {
    let accessToken: string;
    try {
      accessToken = await this.options.accessTokenProvider.getAccessToken();
    } catch {
      return { status: 'retryable_failure', code: 'fcm_auth_unavailable' };
    }

    const response = await this.fetchImpl(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(this.options.projectId)}/messages:send`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: message.title, body: message.body },
            ...(message.destination
              ? { data: { destination: message.destination } }
              : {}),
          },
        }),
      },
    );
    const body = await parseJsonSafely(response);

    if (response.ok) {
      const name =
        body && typeof body === 'object'
          ? (body as { name?: unknown }).name
          : undefined;
      return typeof name === 'string' && name
        ? { status: 'delivered', providerMessageId: name }
        : { status: 'delivered' };
    }

    const providerCode = extractFcmErrorCode(body);
    const code = normalizeFcmCode(providerCode, response.status);
    if (providerCode === 'UNREGISTERED') {
      return { status: 'invalid_token', code };
    }
    if (
      response.status === 429 ||
      response.status >= 500 ||
      (providerCode && RETRYABLE_FCM_CODES.has(providerCode))
    ) {
      return { status: 'retryable_failure', code };
    }
    return { status: 'permanent_failure', code };
  }
}
