import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  mediaClassifierOutputSchema,
  mediaOcrOutputSchema,
  type MediaClassifierInput,
  type MediaClassifierProviderResult,
  type MediaModerationFailureCode,
  type MediaOcrInput,
  type MediaOcrProviderResult,
} from './contracts.js';
import type { MediaClassifierProvider, MediaOcrProvider } from './provider.js';

const RETRYABLE_HTTP_STATUSES = new Set([
  408, 409, 425, 429, 500, 502, 503, 504,
]);
const MAX_PROVIDER_ATTEMPT = 3;
const PROVIDER_NAME = 'openai-compatible';
export const OPENAI_COMPATIBLE_MEDIA_MAX_RESPONSE_BYTES = 128 * 1024;

type OpenAiCompatibleMediaProviderOptions = {
  baseUrl: string;
  apiKey: string;
  model: string;
  classifierTimeoutMs: number;
  ocrTimeoutMs: number;
  fetchImpl?: typeof fetch;
};

type ProviderEnvelope = {
  choices?: unknown;
};

type ImageDetail = 'low' | 'high';
type RequestFailureKind = 'upstream' | 'invalid_result';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const boundedLatency = (startedAt: number, finishedAt: number): number => {
  if (!Number.isFinite(startedAt) || !Number.isFinite(finishedAt)) return 0;
  return Math.min(120_000, Math.max(0, Math.trunc(finishedAt - startedAt)));
};

const readContent = (envelope: ProviderEnvelope): unknown => {
  if (!Array.isArray(envelope.choices) || envelope.choices.length === 0) {
    throw new Error('missing_choice');
  }
  const choice = envelope.choices[0];
  if (!isRecord(choice) || !isRecord(choice.message)) {
    throw new Error('missing_message');
  }
  const content = choice.message.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('missing_content');
  }
  return JSON.parse(content) as unknown;
};

const classifierPrompt = `You are an image signal classifier for a fitness social network.
Return JSON only. Do not decide whether content is published.
Use schemaVersion 1, parserVersion 1 and policyVersion "social-image-v1".
Return exactly these fields: schemaVersion, parserVersion, policyVersion, categories, fitnessContexts, riskContexts.
Each categories item must contain category, confidence (none|low|medium|high), severity (none|low|medium|high|critical).
Allowed categories: sexual_explicit, nudity, sexualized_presentation, possible_minor_safety, graphic_violence, hate_symbol, self_harm, personal_data, spam_or_scam.
Allowed fitnessContexts: adult_gym_photo, sportswear, fitness_pose, bodybuilding_stage, progress_photo.
Allowed riskContexts: erotic_context, sexual_activity.
Ordinary adult gym photos, sportswear, fitness poses and progress photos must not be treated as sexual content without actual sexual context.
Do not infer a precise age. possible_minor_safety is only a conservative signal when there is genuine minor-safety ambiguity.
Do not include explanations, quotations, hidden reasoning, OCR text, or fields outside the schema.`;

const ocrPrompt = `Extract visible text from this image for a fitness social-network moderation pipeline.
Return JSON only with exactly: schemaVersion, parserVersion, text.
Use schemaVersion 1 and parserVersion 1.
Preserve readable text in natural reading order, separated by newlines where useful.
If no text is visible, return an empty string.
Do not add explanations, translations, guesses, hidden reasoning, or fields outside the schema.`;

const validateConfiguration = (
  options: OpenAiCompatibleMediaProviderOptions,
): { endpoint: string; apiKey: string; model: string } => {
  const baseUrl = options.baseUrl.trim().replace(/\/+$/u, '');
  const apiKey = options.apiKey.trim();
  const model = options.model.trim();
  if (!baseUrl || !apiKey || !model) {
    throw new Error('Media moderation provider configuration is incomplete');
  }
  for (const timeoutMs of [options.classifierTimeoutMs, options.ocrTimeoutMs]) {
    if (
      !Number.isSafeInteger(timeoutMs) ||
      timeoutMs < 100 ||
      timeoutMs > 30_000
    ) {
      throw new Error('Media moderation timeout is invalid');
    }
  }
  return { endpoint: `${baseUrl}/chat/completions`, apiKey, model };
};

const validAttempt = (attempt: number): boolean =>
  Number.isSafeInteger(attempt) &&
  attempt >= 1 &&
  attempt <= MAX_PROVIDER_ATTEMPT;

const imageContent = (image: Buffer, detail: ImageDetail) => ({
  type: 'image_url' as const,
  image_url: {
    url: `data:image/jpeg;base64,${image.toString('base64')}`,
    detail,
  },
});

const discardResponseBody = async (response: Response): Promise<void> => {
  if (!response.body) return;
  await response.body.cancel().catch(() => undefined);
};

const readBoundedResponseText = async (response: Response): Promise<string> => {
  const contentLength = response.headers.get('content-length');
  if (contentLength && /^\d+$/u.test(contentLength)) {
    const declaredLength = Number(contentLength);
    if (
      !Number.isSafeInteger(declaredLength) ||
      declaredLength > OPENAI_COMPATIBLE_MEDIA_MAX_RESPONSE_BYTES
    ) {
      await discardResponseBody(response);
      throw new Error('response_too_large');
    }
  }

  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      totalBytes += chunk.length;
      if (totalBytes > OPENAI_COMPATIBLE_MEDIA_MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error('response_too_large');
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, totalBytes).toString('utf8');
};

const requestJson = async (options: {
  endpoint: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  prompt: string;
  image: Buffer;
  detail: ImageDetail;
  fetchImpl: typeof fetch;
}): Promise<
  | { status: 'completed'; latencyMs: number; output: unknown }
  | {
      status: 'timeout' | 'retryable_failure' | 'failed';
      latencyMs: number;
      retryable: boolean;
      failureKind: RequestFailureKind;
    }
> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await options.fetchImpl(options.endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${options.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: options.model,
        temperature: 0,
        max_tokens: 1200,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: options.prompt },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Analyze this normalized JPEG.' },
              imageContent(options.image, options.detail),
            ],
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      await discardResponseBody(response);
      const retryable = RETRYABLE_HTTP_STATUSES.has(response.status);
      return {
        status: retryable ? 'retryable_failure' : 'failed',
        retryable,
        latencyMs: boundedLatency(startedAt, Date.now()),
        failureKind: 'upstream',
      };
    }

    try {
      const responseText = await readBoundedResponseText(response);
      const envelope = JSON.parse(responseText) as unknown;
      if (!isRecord(envelope)) throw new Error('invalid_envelope');
      return {
        status: 'completed',
        latencyMs: boundedLatency(startedAt, Date.now()),
        output: readContent(envelope),
      };
    } catch {
      const latencyMs = boundedLatency(startedAt, Date.now());
      if (controller.signal.aborted) {
        return {
          status: 'timeout',
          retryable: true,
          latencyMs,
          failureKind: 'upstream',
        };
      }
      return {
        status: 'retryable_failure',
        retryable: true,
        latencyMs,
        failureKind: 'invalid_result',
      };
    }
  } catch {
    const latencyMs = boundedLatency(startedAt, Date.now());
    if (controller.signal.aborted) {
      return {
        status: 'timeout',
        retryable: true,
        latencyMs,
        failureKind: 'upstream',
      };
    }
    return {
      status: 'retryable_failure',
      retryable: true,
      latencyMs,
      failureKind: 'upstream',
    };
  } finally {
    clearTimeout(timeout);
  }
};

const classifierFailure = (
  status: 'timeout' | 'retryable_failure' | 'failed',
  retryable: boolean,
  latencyMs: number,
  failureCode?: MediaModerationFailureCode,
): MediaClassifierProviderResult => ({
  status,
  failureCode:
    failureCode ??
    (status === 'timeout'
      ? 'classifier_timeout'
      : retryable
        ? 'classifier_retry_exhausted'
        : 'classifier_non_retryable_failure'),
  retryable,
  latencyMs,
  provider: PROVIDER_NAME,
});

const ocrFailure = (
  status: 'timeout' | 'retryable_failure' | 'failed',
  retryable: boolean,
  latencyMs: number,
  failureCode?: MediaModerationFailureCode,
): MediaOcrProviderResult => ({
  status,
  failureCode:
    failureCode ??
    (status === 'timeout'
      ? 'ocr_timeout'
      : retryable
        ? 'ocr_retry_exhausted'
        : 'ocr_non_retryable_failure'),
  retryable,
  latencyMs,
  provider: PROVIDER_NAME,
});

export const createOpenAiCompatibleMediaProviders = (
  options: OpenAiCompatibleMediaProviderOptions,
): {
  classifierProvider: MediaClassifierProvider;
  ocrProvider: MediaOcrProvider;
} => {
  const { endpoint, apiKey, model } = validateConfiguration(options);
  const fetchImpl = options.fetchImpl ?? fetch;

  const classifierProvider: MediaClassifierProvider = {
    classifyImage: async (
      input: MediaClassifierInput,
    ): Promise<MediaClassifierProviderResult> => {
      if (!validAttempt(input.attempt)) {
        return classifierFailure('failed', false, 0);
      }
      const result = await requestJson({
        endpoint,
        apiKey,
        model,
        timeoutMs: options.classifierTimeoutMs,
        prompt: classifierPrompt,
        image: input.image,
        detail: 'low',
        fetchImpl,
      });
      if (result.status !== 'completed') {
        return classifierFailure(
          result.status,
          result.retryable,
          result.latencyMs,
          result.failureKind === 'invalid_result'
            ? 'classifier_invalid_result'
            : undefined,
        );
      }
      const parsed = mediaClassifierOutputSchema.safeParse(result.output);
      if (!parsed.success) {
        return classifierFailure(
          'retryable_failure',
          true,
          result.latencyMs,
          'classifier_invalid_result',
        );
      }
      return {
        status: 'completed',
        provider: PROVIDER_NAME,
        model,
        latencyMs: result.latencyMs,
        output: parsed.data,
      };
    },
  };

  const ocrProvider: MediaOcrProvider = {
    extractText: async (
      input: MediaOcrInput,
    ): Promise<MediaOcrProviderResult> => {
      if (!validAttempt(input.attempt)) {
        return ocrFailure('failed', false, 0);
      }
      const result = await requestJson({
        endpoint,
        apiKey,
        model,
        timeoutMs: options.ocrTimeoutMs,
        prompt: ocrPrompt,
        image: input.image,
        detail: 'high',
        fetchImpl,
      });
      if (result.status !== 'completed') {
        return ocrFailure(
          result.status,
          result.retryable,
          result.latencyMs,
          result.failureKind === 'invalid_result'
            ? 'ocr_invalid_result'
            : undefined,
        );
      }
      const parsed = mediaOcrOutputSchema.safeParse(result.output);
      if (!parsed.success) {
        return ocrFailure(
          'retryable_failure',
          true,
          result.latencyMs,
          'ocr_invalid_result',
        );
      }
      return {
        status: 'completed',
        provider: PROVIDER_NAME,
        model,
        latencyMs: result.latencyMs,
        output: parsed.data,
      };
    },
  };

  return { classifierProvider, ocrProvider };
};

export const OPENAI_COMPATIBLE_MEDIA_CONTRACT = {
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  classifierParserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
  ocrParserVersion: MEDIA_OCR_PARSER_VERSION,
  policyVersion: MEDIA_MODERATION_POLICY_VERSION,
} as const;
