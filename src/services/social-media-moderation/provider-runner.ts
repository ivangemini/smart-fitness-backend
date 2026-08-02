import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  mediaClassifierOutputSchema,
  mediaOcrOutputSchema,
  type MediaClassifierInput,
  type MediaClassifierOutput,
  type MediaModerationFailureCode,
  type MediaModerationReasonCode,
  type MediaOcrInput,
  type MediaOcrOutput,
} from '../../modules/media-moderation/contracts.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../../modules/media-moderation/provider.js';

export type CompletedProviderRun<T> = {
  status: 'completed';
  output: T;
  providerIdentifier: string | null;
  modelIdentifier: string | null;
  attempts: number;
  latencyMs: number;
};

export type FailedProviderRun = {
  status: 'failed';
  failureCode: MediaModerationFailureCode;
  reasonCode: MediaModerationReasonCode;
  providerIdentifier: string | null;
  modelIdentifier: string | null;
  attempts: number;
  latencyMs: number;
};

export type ProviderRun<T> = CompletedProviderRun<T> | FailedProviderRun;

export type ProviderRunnerOptions = {
  maxAttempts: number;
  timeoutMs: number;
};

const sanitizeIdentifier = (
  value: string | undefined,
  maxLength: number,
): string | null => {
  const normalized = value?.trim();
  return normalized ? normalized.slice(0, maxLength) : null;
};

const clampLatency = (value: number): number =>
  Number.isFinite(value)
    ? Math.min(120_000, Math.max(0, Math.trunc(value)))
    : 0;

const withTimeout = async <T>(
  operation: Promise<T>,
  timeoutMs: number,
): Promise<T | null> => {
  let timeout: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
};

const normalizedOptions = (options: ProviderRunnerOptions) => ({
  maxAttempts: Math.min(3, Math.max(1, Math.trunc(options.maxAttempts))),
  timeoutMs: Math.min(30_000, Math.max(500, Math.trunc(options.timeoutMs))),
});

export const emptyMediaClassifierOutput = (): MediaClassifierOutput => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
  policyVersion: MEDIA_MODERATION_POLICY_VERSION,
  categories: [],
  fitnessContexts: [],
  riskContexts: [],
});

export const runMediaClassifier = async (
  provider: MediaClassifierProvider,
  input: Omit<MediaClassifierInput, 'attempt'>,
  options: ProviderRunnerOptions,
): Promise<ProviderRun<MediaClassifierOutput>> => {
  const bounded = normalizedOptions(options);
  let attempts = 0;
  let latencyMs = 0;
  let providerIdentifier: string | null = null;
  let modelIdentifier: string | null = null;
  let lastFailure: MediaModerationFailureCode = 'classifier_retry_exhausted';
  let lastReason: MediaModerationReasonCode = 'classifier_failed';

  for (let attempt = 1; attempt <= bounded.maxAttempts; attempt += 1) {
    attempts = attempt;
    let result: Awaited<
      ReturnType<MediaClassifierProvider['classifyImage']>
    > | null;
    try {
      result = await withTimeout(
        Promise.resolve().then(() =>
          provider.classifyImage({ ...input, attempt }),
        ),
        bounded.timeoutMs,
      );
    } catch {
      lastFailure = 'classifier_retry_exhausted';
      lastReason = 'classifier_failed';
      continue;
    }
    if (!result) {
      lastFailure = 'classifier_timeout';
      lastReason = 'classifier_timeout';
      latencyMs += bounded.timeoutMs;
      continue;
    }
    latencyMs += clampLatency(result.latencyMs);
    providerIdentifier = sanitizeIdentifier(result.provider, 80);
    modelIdentifier = sanitizeIdentifier(result.model, 160);
    if (result.status === 'completed') {
      const parsed = mediaClassifierOutputSchema.safeParse(result.output);
      if (parsed.success) {
        return {
          status: 'completed',
          output: parsed.data,
          providerIdentifier,
          modelIdentifier,
          attempts,
          latencyMs,
        };
      }
      lastFailure = 'classifier_invalid_result';
      lastReason = 'classifier_invalid_result';
      continue;
    }
    if (!result.failureCode.startsWith('classifier_')) {
      lastFailure = 'classifier_invalid_result';
      lastReason = 'classifier_invalid_result';
      continue;
    }
    lastFailure = result.failureCode;
    lastReason =
      result.status === 'unavailable'
        ? 'classifier_unavailable'
        : result.status === 'timeout'
          ? 'classifier_timeout'
          : 'classifier_failed';
    if (!result.retryable || result.status === 'unavailable') break;
  }

  return {
    status: 'failed',
    failureCode: lastFailure,
    reasonCode: lastReason,
    providerIdentifier,
    modelIdentifier,
    attempts,
    latencyMs,
  };
};

export const runMediaOcr = async (
  provider: MediaOcrProvider,
  input: Omit<MediaOcrInput, 'attempt'>,
  options: ProviderRunnerOptions,
): Promise<ProviderRun<MediaOcrOutput>> => {
  const bounded = normalizedOptions(options);
  let attempts = 0;
  let latencyMs = 0;
  let providerIdentifier: string | null = null;
  let modelIdentifier: string | null = null;
  let lastFailure: MediaModerationFailureCode = 'ocr_retry_exhausted';
  let lastReason: MediaModerationReasonCode = 'ocr_failed';

  for (let attempt = 1; attempt <= bounded.maxAttempts; attempt += 1) {
    attempts = attempt;
    let result: Awaited<ReturnType<MediaOcrProvider['extractText']>> | null;
    try {
      result = await withTimeout(
        Promise.resolve().then(() =>
          provider.extractText({ ...input, attempt }),
        ),
        bounded.timeoutMs,
      );
    } catch {
      lastFailure = 'ocr_retry_exhausted';
      lastReason = 'ocr_failed';
      continue;
    }
    if (!result) {
      lastFailure = 'ocr_timeout';
      lastReason = 'ocr_timeout';
      latencyMs += bounded.timeoutMs;
      continue;
    }
    latencyMs += clampLatency(result.latencyMs);
    providerIdentifier = sanitizeIdentifier(result.provider, 80);
    modelIdentifier = sanitizeIdentifier(result.model, 160);
    if (result.status === 'completed') {
      const parsed = mediaOcrOutputSchema.safeParse(result.output);
      if (parsed.success) {
        return {
          status: 'completed',
          output: parsed.data,
          providerIdentifier,
          modelIdentifier,
          attempts,
          latencyMs,
        };
      }
      lastFailure = 'ocr_invalid_result';
      lastReason = 'ocr_invalid_result';
      continue;
    }
    if (!result.failureCode.startsWith('ocr_')) {
      lastFailure = 'ocr_invalid_result';
      lastReason = 'ocr_invalid_result';
      continue;
    }
    lastFailure = result.failureCode;
    lastReason =
      result.status === 'unavailable'
        ? 'ocr_unavailable'
        : result.status === 'timeout'
          ? 'ocr_timeout'
          : 'ocr_failed';
    if (!result.retryable || result.status === 'unavailable') break;
  }

  return {
    status: 'failed',
    failureCode: lastFailure,
    reasonCode: lastReason,
    providerIdentifier,
    modelIdentifier,
    attempts,
    latencyMs,
  };
};
