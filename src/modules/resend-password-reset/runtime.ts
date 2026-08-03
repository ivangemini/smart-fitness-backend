import type {
  PasswordResetDelivery,
  PasswordResetDeliveryRequest,
} from '../../services/auth/password-reset-delivery.js';
import {
  PROVIDER_HTTP_MAX_TIMEOUT_MS,
  PROVIDER_HTTP_MIN_TIMEOUT_MS,
  ProviderHttpTransportError,
  type ProviderHttpResponse,
  type ProviderHttpTransport,
} from '../provider-http/index.js';
import {
  RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES,
  ResendPasswordResetContractError,
  buildResendPasswordResetRequest,
  parseResendPasswordResetResponse,
} from './contract.js';

const RESEND_PASSWORD_RESET_MIN_ATTEMPTS = 1;
const RESEND_PASSWORD_RESET_MAX_ATTEMPTS = 3;
const RESEND_PASSWORD_RESET_MAX_RETRY_DELAY_MS = 30_000;
const DEFAULT_RETRY_DELAYS_MS = [250, 1_000] as const;
const JSON_CONTENT_TYPE = 'application/json';

const RESEND_ERROR_NAMES = [
  'invalid_idempotency_key',
  'validation_error',
  'missing_api_key',
  'restricted_api_key',
  'invalid_api_key',
  'not_found',
  'method_not_allowed',
  'invalid_idempotent_request',
  'concurrent_idempotent_requests',
  'invalid_attachment',
  'invalid_from_address',
  'invalid_access',
  'invalid_parameter',
  'invalid_region',
  'missing_required_field',
  'monthly_quota_exceeded',
  'daily_quota_exceeded',
  'rate_limit_exceeded',
  'security_error',
  'application_error',
  'internal_server_error',
] as const;
type ResendErrorName = (typeof RESEND_ERROR_NAMES)[number];

const supportedErrorNames = new Set<string>(RESEND_ERROR_NAMES);

export const RESEND_PASSWORD_RESET_RUNTIME_ERROR_CODES = [
  'invalid_configuration',
  'delivery_failed',
] as const;
export type ResendPasswordResetRuntimeErrorCode =
  (typeof RESEND_PASSWORD_RESET_RUNTIME_ERROR_CODES)[number];

export class ResendPasswordResetRuntimeError extends Error {
  constructor(readonly code: ResendPasswordResetRuntimeErrorCode) {
    super('Password reset delivery failed');
    this.name = 'ResendPasswordResetRuntimeError';
  }
}

export type ResendPasswordResetDeliveryOptions = {
  apiKey: string;
  fromAddress: string;
  appLinkBaseUrl: string;
  timeoutMs: number;
  maxAttempts: number;
  transport: ProviderHttpTransport;
  sleep?: (delayMs: number) => Promise<void>;
};

type AttemptFailure = {
  retryable: boolean;
  retryAfterMs: number | null;
};

const validateRuntimeOptions = (
  options: ResendPasswordResetDeliveryOptions,
): void => {
  if (
    !Number.isSafeInteger(options.timeoutMs) ||
    options.timeoutMs < PROVIDER_HTTP_MIN_TIMEOUT_MS ||
    options.timeoutMs > PROVIDER_HTTP_MAX_TIMEOUT_MS ||
    !Number.isSafeInteger(options.maxAttempts) ||
    options.maxAttempts < RESEND_PASSWORD_RESET_MIN_ATTEMPTS ||
    options.maxAttempts > RESEND_PASSWORD_RESET_MAX_ATTEMPTS
  ) {
    throw new ResendPasswordResetRuntimeError('invalid_configuration');
  }
};

const isJsonContentType = (value: string | null): boolean =>
  value?.split(';', 1)[0]?.trim().toLowerCase() === JSON_CONTENT_TYPE;

const parseResendErrorName = (
  response: ProviderHttpResponse,
): ResendErrorName | null => {
  if (
    !response.body.length ||
    response.body.length > RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES
  ) {
    return null;
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(response.body.toString('utf8'));
  } catch {
    return null;
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    return null;
  }
  const record = decoded as Record<string, unknown>;
  const name = record.name;
  if (
    typeof name !== 'string' ||
    name.length > 64 ||
    !/^[a-z][a-z0-9_]+$/u.test(name) ||
    !supportedErrorNames.has(name)
  ) {
    return null;
  }
  const statusCode = record.statusCode;
  if (
    statusCode !== undefined &&
    (!Number.isInteger(statusCode) || statusCode !== response.status)
  ) {
    return null;
  }
  return name as ResendErrorName;
};

const classifyResponseFailure = (
  response: ProviderHttpResponse,
): AttemptFailure => {
  const errorName = parseResendErrorName(response);
  if (
    response.status === 409 &&
    errorName === 'concurrent_idempotent_requests'
  ) {
    return { retryable: true, retryAfterMs: response.rateLimit.retryAfterMs };
  }
  if (response.status === 409) {
    return { retryable: false, retryAfterMs: null };
  }
  if (response.status === 429) {
    return {
      retryable: errorName === 'rate_limit_exceeded',
      retryAfterMs:
        errorName === 'rate_limit_exceeded'
          ? response.rateLimit.retryAfterMs
          : null,
    };
  }
  if (response.status >= 500 && response.status <= 599) {
    return { retryable: true, retryAfterMs: response.rateLimit.retryAfterMs };
  }
  if (response.classification === 'retryable_failure') {
    return { retryable: true, retryAfterMs: response.rateLimit.retryAfterMs };
  }
  return { retryable: false, retryAfterMs: null };
};

const retryDelayMs = (
  failedAttempt: number,
  retryAfterMs: number | null,
): number => {
  if (retryAfterMs !== null) {
    return Math.min(
      RESEND_PASSWORD_RESET_MAX_RETRY_DELAY_MS,
      Math.max(0, Math.trunc(retryAfterMs)),
    );
  }
  return DEFAULT_RETRY_DELAYS_MS[failedAttempt - 1] ?? 0;
};

const transportFailure = (error: unknown): AttemptFailure => {
  if (error instanceof ProviderHttpTransportError) {
    return { retryable: error.retryable, retryAfterMs: null };
  }
  return { retryable: false, retryAfterMs: null };
};

export const createResendPasswordResetDelivery = (
  options: ResendPasswordResetDeliveryOptions,
): PasswordResetDelivery => {
  validateRuntimeOptions(options);
  const sleep = options.sleep ?? ((delayMs) => new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  }));

  return {
    enabled: true,
    send: async (request: PasswordResetDeliveryRequest): Promise<void> => {
      let resendRequest;
      try {
        resendRequest = buildResendPasswordResetRequest({
          ...request,
          apiKey: options.apiKey,
          fromAddress: options.fromAddress,
          appLinkBaseUrl: options.appLinkBaseUrl,
        });
      } catch (error) {
        if (error instanceof ResendPasswordResetContractError) {
          throw new ResendPasswordResetRuntimeError('delivery_failed');
        }
        throw new ResendPasswordResetRuntimeError('delivery_failed');
      }

      for (let attempt = 1; attempt <= options.maxAttempts; attempt += 1) {
        let failure: AttemptFailure;
        try {
          const response = await options.transport.request({
            method: resendRequest.method,
            url: resendRequest.url,
            headers: resendRequest.headers,
            body: resendRequest.body,
            timeoutMs: options.timeoutMs,
            maxResponseBytes: resendRequest.maxResponseBytes,
          });
          if (
            response.status === 200 &&
            response.classification === 'success' &&
            isJsonContentType(response.contentType)
          ) {
            parseResendPasswordResetResponse(response.body);
            return;
          }
          failure = classifyResponseFailure(response);
        } catch (error) {
          if (error instanceof ResendPasswordResetContractError) {
            failure = { retryable: false, retryAfterMs: null };
          } else {
            failure = transportFailure(error);
          }
        }

        if (!failure.retryable || attempt >= options.maxAttempts) {
          throw new ResendPasswordResetRuntimeError('delivery_failed');
        }
        await sleep(retryDelayMs(attempt, failure.retryAfterMs));
      }

      throw new ResendPasswordResetRuntimeError('delivery_failed');
    },
  };
};
