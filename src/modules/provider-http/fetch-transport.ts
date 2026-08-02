import {
  PROVIDER_HTTP_MAX_REQUEST_BYTES,
  PROVIDER_HTTP_MAX_RESPONSE_BYTES,
  PROVIDER_HTTP_MAX_TIMEOUT_MS,
  PROVIDER_HTTP_MIN_TIMEOUT_MS,
  ProviderHttpTransportError,
  classifyProviderHttpStatus,
  type ProviderHttpRequest,
  type ProviderHttpResponse,
  type ProviderHttpTransport,
} from './contracts.js';
import { parseProviderHttpRateLimit } from './rate-limit.js';

const MAX_URL_LENGTH = 2_048;
const MAX_HEADER_COUNT = 32;
const MAX_HEADER_VALUE_LENGTH = 8_192;
const HEADER_NAME_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/u;
const forbiddenRequestHeaders = new Set([
  'connection',
  'content-length',
  'host',
  'transfer-encoding',
]);

export type ProviderFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

const invalidRequest = (): never => {
  throw new ProviderHttpTransportError('invalid_request');
};

const validateIntegerBound = (
  value: number,
  minimum: number,
  maximum: number,
): void => {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    invalidRequest();
  }
};

const validateTarget = (value: string): URL => {
  if (!value || value.length > MAX_URL_LENGTH) invalidRequest();
  let target: URL;
  try {
    target = new URL(value);
  } catch {
    return invalidRequest();
  }
  if (
    target.protocol !== 'https:' ||
    target.username ||
    target.password ||
    target.hash
  ) {
    invalidRequest();
  }
  return target;
};

const buildHeaders = (
  input: Readonly<Record<string, string>> | undefined,
): Headers => {
  const entries = Object.entries(input ?? {});
  if (entries.length > MAX_HEADER_COUNT) invalidRequest();

  const headers = new Headers();
  for (const [name, value] of entries) {
    const normalizedName = name.trim().toLowerCase();
    if (
      !HEADER_NAME_PATTERN.test(normalizedName) ||
      forbiddenRequestHeaders.has(normalizedName) ||
      value.length > MAX_HEADER_VALUE_LENGTH ||
      /[\r\n]/u.test(value)
    ) {
      invalidRequest();
    }
    headers.set(normalizedName, value);
  }
  if (!headers.has('accept-encoding')) {
    headers.set('accept-encoding', 'identity');
  }
  return headers;
};

const parseDeclaredLength = (value: string | null): number | null => {
  if (value === null) return null;
  if (!/^\d+$/u.test(value.trim())) {
    throw new ProviderHttpTransportError('invalid_response');
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new ProviderHttpTransportError('invalid_response');
  }
  return parsed;
};

const readBoundedBody = async (
  response: Response,
  maxResponseBytes: number,
): Promise<Buffer> => {
  const declaredLength = parseDeclaredLength(
    response.headers.get('content-length'),
  );
  if (declaredLength !== null && declaredLength > maxResponseBytes) {
    throw new ProviderHttpTransportError('response_too_large');
  }
  if (!response.body) return Buffer.alloc(0);

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      const chunk = Buffer.from(result.value);
      totalBytes += chunk.length;
      if (totalBytes > maxResponseBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ProviderHttpTransportError('response_too_large');
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, totalBytes);
};

const boundedContentType = (value: string | null): string | null => {
  if (value === null) return null;
  if (value.length > 256 || /[\r\n]/u.test(value)) {
    throw new ProviderHttpTransportError('invalid_response');
  }
  return value;
};

export class FetchProviderHttpTransport implements ProviderHttpTransport {
  constructor(
    private readonly fetchImpl: ProviderFetch = globalThis.fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async request(input: ProviderHttpRequest): Promise<ProviderHttpResponse> {
    validateIntegerBound(
      input.timeoutMs,
      PROVIDER_HTTP_MIN_TIMEOUT_MS,
      PROVIDER_HTTP_MAX_TIMEOUT_MS,
    );
    validateIntegerBound(
      input.maxResponseBytes,
      1,
      PROVIDER_HTTP_MAX_RESPONSE_BYTES,
    );
    if ((input.body?.length ?? 0) > PROVIDER_HTTP_MAX_REQUEST_BYTES) {
      invalidRequest();
    }
    if (input.method === 'GET' && input.body !== undefined) invalidRequest();
    if (input.signal?.aborted) {
      throw new ProviderHttpTransportError('cancelled');
    }

    const target = validateTarget(input.url);
    const headers = buildHeaders(input.headers);
    const controller = new AbortController();
    let timedOut = false;
    const cancel = (): void => controller.abort();
    input.signal?.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, input.timeoutMs);

    try {
      const init: RequestInit = {
        method: input.method,
        headers,
        redirect: 'manual',
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
        ...(input.body ? { body: input.body } : {}),
      };
      const response = await this.fetchImpl(target, init);
      const status = response.status;
      const body = await readBoundedBody(response, input.maxResponseBytes);
      return {
        status,
        classification: classifyProviderHttpStatus(status),
        contentType: boundedContentType(response.headers.get('content-type')),
        body,
        rateLimit: parseProviderHttpRateLimit(response.headers, this.now()),
      };
    } catch (error) {
      if (error instanceof ProviderHttpTransportError) throw error;
      if (input.signal?.aborted) {
        throw new ProviderHttpTransportError('cancelled');
      }
      if (timedOut) throw new ProviderHttpTransportError('timeout');
      throw new ProviderHttpTransportError('network_error');
    } finally {
      clearTimeout(timeout);
      input.signal?.removeEventListener('abort', cancel);
    }
  }
}
