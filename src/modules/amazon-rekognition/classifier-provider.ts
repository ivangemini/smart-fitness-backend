import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  type MediaClassifierInput,
  type MediaClassifierOutput,
  type MediaProviderCallContext,
  type MediaProviderFailure,
  type MediaProviderResult,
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

const MAX_PROVIDER_RETRY_AFTER_MS = 300_000;
const MAX_PROVIDER_ATTEMPT = 3;
const REKOGNITION_CONTENT_TYPE = 'application/x-amz-json-1.1';
const RETRYABLE_REKOGNITION_ERROR_CODES = new Set([
  'ProvisionedThroughputExceededException',
  'ThrottlingException',
]);

export type AmazonRekognitionClassifierProviderOptions = {
  region: string;
  credentials: AmazonRekognitionCredentials;
  transport: ProviderHttpTransport;
  circuitBreaker?: ProviderHttpCircuitBreaker;
  now?: () => Date;
  nowMs?: () => number;
};

const failure = (
  reason: MediaProviderFailure['reason'],
  retryable: boolean,
  retryAfterMs?: number,
): MediaProviderFailure => ({
  ok: false,
  reason,
  retryable,
  ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
});

const boundedRetryAfter = (value: number | null): number | undefined => {
  if (value === null || !Number.isFinite(value)) return undefined;
  return Math.min(
    MAX_PROVIDER_RETRY_AFTER_MS,
    Math.max(0, Math.trunc(value)),
  );
};

const boundedLatency = (startedAt: number, finishedAt: number): number => {
  if (!Number.isFinite(startedAt) || !Number.isFinite(finishedAt)) return 0;
  return Math.min(60_000, Math.max(0, Math.trunc(finishedAt - startedAt)));
};

const normalizeAwsErrorCode = (value: string): string | null => {
  if (!value || value.length > 256 || /[\r\n]/u.test(value)) return null;
  const hashSegment = value.split('#').at(-1) ?? value;
  const colonSegment = hashSegment.split(':')[0] ?? hashSegment;
  return /^[A-Za-z][A-Za-z0-9]+$/u.test(colonSegment)
    ? colonSegment
    : null;
};

const parseAwsErrorCode = (body: Buffer): string | null => {
  if (!body.length || body.length > AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES) {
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
  circuitBreaker: ProviderHttpCircuitBreaker | undefined,
): MediaProviderFailure => {
  if (error.code === 'cancelled') return failure('cancelled', false);
  if (error.code === 'timeout') return failure('timeout', true);
  if (error.code === 'network_error') return failure('network_error', true);
  if (error.code === 'circuit_open') {
    const retryAfterMs = boundedRetryAfter(
      circuitBreaker?.snapshot().retryAfterMs ?? null,
    );
    return failure('circuit_open', true, retryAfterMs);
  }
  if (
    error.code === 'response_too_large' ||
    error.code === 'invalid_response'
  ) {
    return failure('invalid_response', false);
  }
  return failure('classifier_unavailable', false);
};

const mapResponse = (
  response: ProviderHttpResponse,
  context: MediaProviderCallContext,
  startedAt: number,
  nowMs: () => number,
): MediaProviderResult<MediaClassifierOutput> => {
  if (response.classification === 'retryable_failure') {
    const retryAfterMs = boundedRetryAfter(response.rateLimit.retryAfterMs);
    if (isRetryableRekognitionResponse(response)) {
      return failure('rate_limited', true, retryAfterMs);
    }
    return failure('network_error', true, retryAfterMs);
  }
  if (response.classification === 'terminal_failure') {
    return failure('provider_rejected', false);
  }
  if (
    response.status !== 200 ||
    !contentTypeIsRekognitionJson(response.contentType)
  ) {
    return failure('invalid_response', false);
  }

  try {
    const parsed = parseAmazonRekognitionClassifierResponse(response.body);
    return {
      ok: true,
      value: parsed.output,
      metadata: {
        provider: AMAZON_REKOGNITION_CLASSIFIER_PROVIDER,
        model: parsed.model,
        parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
        policyVersion: MEDIA_MODERATION_POLICY_VERSION,
        latencyMs: boundedLatency(startedAt, nowMs()),
        attempt: context.attempt,
      },
    };
  } catch (error) {
    if (error instanceof AmazonRekognitionClassifierContractError) {
      return failure('invalid_response', false);
    }
    return failure('classifier_unavailable', false);
  }
};

const validContext = (
  input: MediaClassifierInput,
  context: MediaProviderCallContext,
): boolean =>
  Number.isSafeInteger(context.attempt) &&
  context.attempt >= 1 &&
  context.attempt <= MAX_PROVIDER_ATTEMPT &&
  input.attempt === context.attempt &&
  Number.isSafeInteger(context.timeoutMs) &&
  context.timeoutMs >= PROVIDER_HTTP_MIN_TIMEOUT_MS &&
  context.timeoutMs <= PROVIDER_HTTP_MAX_TIMEOUT_MS;

export const createAmazonRekognitionClassifierProvider = (
  options: AmazonRekognitionClassifierProviderOptions,
): MediaClassifierProvider => {
  buildAmazonRekognitionClassifierEndpoint(options.region);
  const region = options.region as AmazonRekognitionClassifierRegion;
  const now = options.now ?? (() => new Date());
  const nowMs = options.nowMs ?? Date.now;

  return {
    classifyImage: async (
      input,
      context,
    ): Promise<MediaProviderResult<MediaClassifierOutput>> => {
      if (context.signal.aborted) return failure('cancelled', false);
      if (!validContext(input, context)) {
        return failure('provider_rejected', false);
      }
      const startedAt = nowMs();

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
              timeoutMs: context.timeoutMs,
              maxResponseBytes: request.maxResponseBytes,
              signal: context.signal,
            }),
          );
        const response = options.circuitBreaker
          ? await options.circuitBreaker.execute(operation)
          : await operation();
        return mapResponse(response, context, startedAt, nowMs);
      } catch (error) {
        if (error instanceof ProviderHttpTransportError) {
          return mapTransportError(error, options.circuitBreaker);
        }
        if (error instanceof AmazonRekognitionClassifierContractError) {
          return failure('provider_rejected', false);
        }
        if (
          error instanceof AmazonRekognitionEndpointError ||
          error instanceof AmazonRekognitionSigningError
        ) {
          return failure('classifier_unavailable', false);
        }
        return failure('classifier_unavailable', false);
      }
    },
  };
};
