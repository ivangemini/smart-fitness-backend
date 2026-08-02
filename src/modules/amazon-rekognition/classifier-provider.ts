import {
  type MediaClassifierInput,
  type MediaClassifierOutput,
  type MediaClassifierProviderResult,
  type MediaModerationFailureCode,
  type MediaProviderFailureStatus,
} from '../media-moderation/contracts.js';
import type { MediaClassifierProvider } from '../media-moderation/provider.js';
import {
  PROVIDER_HTTP_MAX_TIMEOUT_MS,
  PROVIDER_HTTP_MIN_TIMEOUT_MS,
  ProviderHttpCircuitBreaker,
  ProviderHttpTransportError,
  type ProviderHttpResponse,
  type ProviderHttpTransport,
} from '../provider-http/index.js';
import {
  AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES,
  AMAZON_REKOGNITION_CLASSIFIER_PROVIDER,
  AmazonRekognitionClassifierContractError,
  buildAmazonRekognitionClassifierRequest,
  parseAmazonRekognitionClassifierResponse,
} from './classifier-contract.js';
import {
  AmazonRekognitionEndpointError,
  buildAmazonRekognitionClassifierEndpoint,
  type AmazonRekognitionClassifierRegion,
} from './endpoint.js';
import {
  AmazonRekognitionSigningError,
  createAmazonRekognitionSignedRequest,
  type AmazonRekognitionCredentials,
} from './signature-v4.js';

const MAX_PROVIDER_ATTEMPT = 3;
const REKOGNITION_CONTENT_TYPE = 'application/x-amz-json-1.1';
const RETRYABLE_REKOGNITION_ERROR_CODES = new Set([
  'ProvisionedThroughputExceededException',
  'ThrottlingException',
]);

export const AMAZON_REKOGNITION_RUNTIME_ERROR_CODES = [
  'invalid_timeout',
] as const;
export type AmazonRekognitionRuntimeErrorCode =
  (typeof AMAZON_REKOGNITION_RUNTIME_ERROR_CODES)[number];

export class AmazonRekognitionRuntimeError extends Error {
  constructor(readonly code: AmazonRekognitionRuntimeErrorCode) {
    super('Amazon Rekognition runtime configuration failed');
    this.name = 'AmazonRekognitionRuntimeError';
  }
}

export type AmazonRekognitionClassifierProviderOptions = {
  region: string;
  credentials: AmazonRekognitionCredentials;
  timeoutMs: number;
  transport: ProviderHttpTransport;
  circuitBreaker?: ProviderHttpCircuitBreaker;
  now?: () => Date;
  nowMs?: () => number;
};

const boundedLatency = (startedAt: number, finishedAt: number): number => {
  if (!Number.isFinite(startedAt) || !Number.isFinite(finishedAt)) return 0;
  return Math.min(120_000, Math.max(0, Math.trunc(finishedAt - startedAt)));
};

const providerFailure = (
  status: MediaProviderFailureStatus,
  failureCode: MediaModerationFailureCode,
  retryable: boolean,
  latencyMs: number,
): MediaClassifierProviderResult => ({
  status,
  failureCode,
  retryable,
  latencyMs,
  provider: AMAZON_REKOGNITION_CLASSIFIER_PROVIDER,
});

const normalizeAwsErrorCode = (value: string): string | null => {
  if (!value || value.length > 256 || /[\r\n]/u.test(value)) return null;
  const hashSegment = value.split('#').at(-1) ?? value;
  const colonSegment = hashSegment.split(':')[0] ?? hashSegment;
  return /^[A-Za-z][A-Za-z0-9]+$/u.test(colonSegment) ? colonSegment : null;
};

const parseAwsErrorCode = (body: Buffer): string | null => {
  if (
    !body.length ||
    body.length > AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES
  ) {
    return null;
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(body.toString('utf8'));
  } catch {
    return null;
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    return null;
  }
  const record = decoded as Record<string, unknown>;
  for (const key of ['__type', 'code', 'Code']) {
    const candidate = record[key];
    if (typeof candidate !== 'string') continue;
    const normalized = normalizeAwsErrorCode(candidate);
    if (normalized) return normalized;
  }
  return null;
};

const isRetryableRekognitionResponse = (
  response: ProviderHttpResponse,
): boolean => {
  if (response.status === 429) return true;
  if (response.status !== 400) return false;
  const code = parseAwsErrorCode(response.body);
  return code !== null && RETRYABLE_REKOGNITION_ERROR_CODES.has(code);
};

const classifyForCircuit = (
  response: ProviderHttpResponse,
): ProviderHttpResponse =>
  isRetryableRekognitionResponse(response)
    ? { ...response, classification: 'retryable_failure' }
    : response;

const contentTypeIsRekognitionJson = (value: string | null): boolean =>
  value?.split(';', 1)[0]?.trim().toLowerCase() === REKOGNITION_CONTENT_TYPE;

const mapTransportError = (
  error: ProviderHttpTransportError,
  latencyMs: number,
): MediaClassifierProviderResult => {
  if (error.code === 'timeout') {
    return providerFailure(
      'timeout',
      'classifier_timeout',
      true,
      latencyMs,
    );
  }
  if (
    error.code === 'network_error' ||
    error.code === 'circuit_open' ||
    error.code === 'cancelled'
  ) {
    return providerFailure(
      'retryable_failure',
      'classifier_retry_exhausted',
      true,
      latencyMs,
    );
  }
  if (
    error.code === 'response_too_large' ||
    error.code === 'invalid_response'
  ) {
    return providerFailure(
      'failed',
      'classifier_invalid_result',
      false,
      latencyMs,
    );
  }
  return providerFailure(
    'unavailable',
    'classifier_unavailable',
    true,
    latencyMs,
  );
};

const mapResponse = (
  response: ProviderHttpResponse,
  latencyMs: number,
): MediaClassifierProviderResult => {
  if (response.classification === 'retryable_failure') {
    return providerFailure(
      'retryable_failure',
      'classifier_retry_exhausted',
      true,
      latencyMs,
    );
  }
  if (response.classification === 'terminal_failure') {
    return providerFailure(
      'failed',
      'classifier_non_retryable_failure',
      false,
      latencyMs,
    );
  }
  if (
    response.status !== 200 ||
    !contentTypeIsRekognitionJson(response.contentType)
  ) {
    return providerFailure(
      'failed',
      'classifier_invalid_result',
      false,
      latencyMs,
    );
  }

  try {
    const parsed = parseAmazonRekognitionClassifierResponse(response.body);
    return {
      status: 'completed',
      provider: AMAZON_REKOGNITION_CLASSIFIER_PROVIDER,
      model: parsed.model,
      latencyMs,
      output: parsed.output,
    };
  } catch (error) {
    if (error instanceof AmazonRekognitionClassifierContractError) {
      return providerFailure(
        'failed',
        'classifier_invalid_result',
        false,
        latencyMs,
      );
    }
    return providerFailure(
      'unavailable',
      'classifier_unavailable',
      true,
      latencyMs,
    );
  }
};

const validAttempt = (input: MediaClassifierInput): boolean =>
  Number.isSafeInteger(input.attempt) &&
  input.attempt >= 1 &&
  input.attempt <= MAX_PROVIDER_ATTEMPT;

const validateTimeout = (timeoutMs: number): void => {
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < PROVIDER_HTTP_MIN_TIMEOUT_MS ||
    timeoutMs > PROVIDER_HTTP_MAX_TIMEOUT_MS
  ) {
    throw new AmazonRekognitionRuntimeError('invalid_timeout');
  }
};

export const createAmazonRekognitionClassifierProvider = (
  options: AmazonRekognitionClassifierProviderOptions,
): MediaClassifierProvider => {
  buildAmazonRekognitionClassifierEndpoint(options.region);
  validateTimeout(options.timeoutMs);
  const region = options.region as AmazonRekognitionClassifierRegion;
  const now = options.now ?? (() => new Date());
  const nowMs = options.nowMs ?? Date.now;

  return {
    classifyImage: async (
      input: MediaClassifierInput,
    ): Promise<MediaClassifierProviderResult> => {
      const startedAt = nowMs();
      if (!validAttempt(input)) {
        return providerFailure(
          'failed',
          'classifier_non_retryable_failure',
          false,
          boundedLatency(startedAt, nowMs()),
        );
      }

      try {
        const request = buildAmazonRekognitionClassifierRequest(input);
        const signed = createAmazonRekognitionSignedRequest({
          request,
          region,
          credentials: options.credentials,
          now: now(),
        });
        const operation = async (): Promise<ProviderHttpResponse> =>
          classifyForCircuit(
            await options.transport.request({
              method: request.method,
              url: signed.url,
              headers: signed.headers,
              body: signed.body,
              timeoutMs: options.timeoutMs,
              maxResponseBytes: request.maxResponseBytes,
              signal: new AbortController().signal,
            }),
          );
        const response = options.circuitBreaker
          ? await options.circuitBreaker.execute(operation)
          : await operation();
        return mapResponse(
          response,
          boundedLatency(startedAt, nowMs()),
        );
      } catch (error) {
        const latencyMs = boundedLatency(startedAt, nowMs());
        if (error instanceof ProviderHttpTransportError) {
          return mapTransportError(error, latencyMs);
        }
        if (error instanceof AmazonRekognitionClassifierContractError) {
          return providerFailure(
            'failed',
            'classifier_non_retryable_failure',
            false,
            latencyMs,
          );
        }
        if (
          error instanceof AmazonRekognitionEndpointError ||
          error instanceof AmazonRekognitionSigningError ||
          error instanceof AmazonRekognitionRuntimeError
        ) {
          return providerFailure(
            'unavailable',
            'classifier_unavailable',
            true,
            latencyMs,
          );
        }
        return providerFailure(
          'unavailable',
          'classifier_unavailable',
          true,
          latencyMs,
        );
      }
    },
  };
};
