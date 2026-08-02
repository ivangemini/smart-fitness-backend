export const PROVIDER_HTTP_MIN_TIMEOUT_MS = 100;
export const PROVIDER_HTTP_MAX_TIMEOUT_MS = 30_000;
export const PROVIDER_HTTP_MAX_REQUEST_BYTES = 16 * 1024 * 1024;
export const PROVIDER_HTTP_MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
export const PROVIDER_HTTP_MAX_RETRY_AFTER_MS = 60 * 60 * 1000;

export const PROVIDER_HTTP_RESPONSE_CLASSIFICATIONS = [
  'success',
  'retryable_failure',
  'terminal_failure',
] as const;
export type ProviderHttpResponseClassification =
  (typeof PROVIDER_HTTP_RESPONSE_CLASSIFICATIONS)[number];

export type ProviderHttpMethod = 'GET' | 'POST';

export type ProviderHttpRateLimit = {
  retryAfterMs: number | null;
  remaining: number | null;
  resetAt: Date | null;
};

export type ProviderHttpRequest = {
  method: ProviderHttpMethod;
  url: string;
  headers?: Readonly<Record<string, string>>;
  body?: Buffer;
  timeoutMs: number;
  maxResponseBytes: number;
  signal?: AbortSignal;
};

export type ProviderHttpResponse = {
  status: number;
  classification: ProviderHttpResponseClassification;
  contentType: string | null;
  body: Buffer;
  rateLimit: ProviderHttpRateLimit;
};

export interface ProviderHttpTransport {
  request(input: ProviderHttpRequest): Promise<ProviderHttpResponse>;
}

export const PROVIDER_HTTP_ERROR_CODES = [
  'invalid_request',
  'cancelled',
  'timeout',
  'network_error',
  'response_too_large',
  'invalid_response',
  'circuit_open',
] as const;
export type ProviderHttpErrorCode = (typeof PROVIDER_HTTP_ERROR_CODES)[number];

const retryableErrorCodes = new Set<ProviderHttpErrorCode>([
  'timeout',
  'network_error',
  'circuit_open',
]);

export class ProviderHttpTransportError extends Error {
  readonly retryable: boolean;

  constructor(readonly code: ProviderHttpErrorCode) {
    super('External provider transport failed');
    this.name = 'ProviderHttpTransportError';
    this.retryable = retryableErrorCodes.has(code);
  }
}

export const classifyProviderHttpStatus = (
  status: number,
): ProviderHttpResponseClassification => {
  if (!Number.isInteger(status) || status < 200 || status > 599) {
    throw new ProviderHttpTransportError('invalid_response');
  }
  if (status >= 200 && status <= 299) return 'success';
  if ([408, 425, 429, 500, 502, 503, 504].includes(status)) {
    return 'retryable_failure';
  }
  return 'terminal_failure';
};
