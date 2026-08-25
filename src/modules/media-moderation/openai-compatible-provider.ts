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
  type MediaProviderFailureStatus,
} from './contracts.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from './provider.js';

export const OPENAI_COMPATIBLE_MEDIA_PROVIDER = 'openai-compatible' as const;

const MAX_PROVIDER_ATTEMPT = 3;
const RETRYABLE_HTTP_STATUSES = new Set([
  408, 409, 425, 429, 500, 502, 503, 504,
]);

type OpenAiCompatibleMediaProviderOptions = {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
};

type ProviderEnvelope = {
  choices?: unknown;
};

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

const validateOptions = (
  options: OpenAiCompatibleMediaProviderOptions,
): {
  endpoint: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  fetchImpl: typeof fetch;
  nowMs: () => number;
} => {
  const baseUrl = options.baseUrl.trim().replace(/\/+$/u, '');
  const apiKey = options.apiKey.trim();
  const model = options.model.trim();
  if (!baseUrl || !apiKey || !model) {
    throw new Error('OpenAI-compatible media provider configuration is incomplete');
  }
  if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs <= 0) {
    throw new Error('OpenAI-compatible media timeout must be a positive integer');
  }
  return {
    endpoint: `${baseUrl}/chat/completions`,
    apiKey,
    model,
    timeoutMs: options.timeoutMs,
    fetchImpl: options.fetchImpl ?? fetch,
    nowMs: options.nowMs ?? Date.now,
  };
};

const validAttempt = (attempt: number): boolean =>
  Number.isSafeInteger(attempt) && attempt >= 1 && attempt <= MAX_PROVIDER_ATTEMPT;

const imageDataUrl = (input: { image: Buffer; mimeType: 'image/jpeg' }): string =>
  `data:${input.mimeType};base64,${input.image.toString('base64')}`;

const classifierSystemPrompt = `You are an image safety signal classifier for a fitness social network.
Return JSON only. Do not decide whether content is published.
Return exactly schemaVersion 1, parserVersion 1 and policyVersion "social-image-v1".
Return categories as an array containing only relevant signals. Each item must contain category, confidence and severity.
Allowed categories: sexual_explicit, nudity, sexualized_presentation, possible_minor_safety, graphic_violence, hate_symbol, self_harm, personal_data, spam_or_scam.
Allowed confidence values: none, low, medium, high.
Allowed severity values: none, low, medium, high, critical.
Return fitnessContexts using only: adult_gym_photo, sportswear, fitness_pose, bodybuilding_stage, progress_photo.
Return riskContexts using only: erotic_context, sexual_activity.
Ordinary adult gym photos, sportswear, bodybuilding poses and progress photos are legitimate fitness contexts and must not be treated as sexual merely because skin or physique is visible.
Do not infer a precise age. possible_minor_safety is only a conservative signal and should be used when apparent youth combines with a safety-relevant sexualized or sensitive context.
Do not include explanations, quotations, hidden reasoning or fields outside the schema.`;

const ocrSystemPrompt = `You are a bounded OCR extractor for image moderation.
Return JSON only with exactly schemaVersion 1, parserVersion 1 and text.
Transcribe visible text from the image without interpreting, translating or adding commentary.
Use an empty string when no text is visible. Keep text at or below 5000 characters.
Do not include hidden reasoning or fields outside the schema.`;

const classifierFailure = (
  status: MediaProviderFailureStatus,
  failureCode: MediaModerationFailureCode,
  retryable: boolean,
  latencyMs: number,
  model: string,
): MediaClassifierProviderResult => ({
  status,
  failureCode,
  retryable,
  latencyMs,
  provider: OPENAI_COMPATIBLE_MEDIA_PROVIDER,
  model,
});

const ocrFailure = (
  status: MediaProviderFailureStatus,
  failureCode: MediaModerationFailureCode,
  retryable: boolean,
  latencyMs: number,
  model: string,
): MediaOcrProviderResult => ({
  status,
  failureCode,
  retryable,
  latencyMs,
  provider: OPENAI_COMPATIBLE_MEDIA_PROVIDER,
  model,
});

const buildRequestBody = (
  model: string,
  systemPrompt: string,
  userText: string,
  dataUrl: string,
): string =>
  JSON.stringify({
    model,
    temperature: 0,
    max_tokens: 900,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ],
  });

export class OpenAiCompatibleMediaClassifierProvider
  implements MediaClassifierProvider
{
  private readonly options: ReturnType<typeof validateOptions>;

  constructor(options: OpenAiCompatibleMediaProviderOptions) {
    this.options = validateOptions(options);
  }

  async classifyImage(
    input: MediaClassifierInput,
  ): Promise<MediaClassifierProviderResult> {
    const startedAt = this.options.nowMs();
    if (!validAttempt(input.attempt)) {
      return classifierFailure(
        'failed',
        'classifier_non_retryable_failure',
        false,
        boundedLatency(startedAt, this.options.nowMs()),
        this.options.model,
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const response = await this.options.fetchImpl(this.options.endpoint, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.options.apiKey}`,
          'content-type': 'application/json',
        },
        body: buildRequestBody(
          this.options.model,
          classifierSystemPrompt,
          JSON.stringify({
            schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
            parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
            policyVersion: MEDIA_MODERATION_POLICY_VERSION,
            assetType: input.assetType,
            width: input.width,
            height: input.height,
            attempt: input.attempt,
          }),
          imageDataUrl(input),
        ),
        signal: controller.signal,
      });
      const responseText = await response.text();
      const latencyMs = boundedLatency(startedAt, this.options.nowMs());

      if (!response.ok) {
        const retryable = RETRYABLE_HTTP_STATUSES.has(response.status);
        return classifierFailure(
          retryable ? 'retryable_failure' : 'failed',
          retryable
            ? 'classifier_retry_exhausted'
            : 'classifier_non_retryable_failure',
          retryable,
          latencyMs,
          this.options.model,
        );
      }

      try {
        const envelope = JSON.parse(responseText) as unknown;
        if (!isRecord(envelope)) throw new Error('invalid_envelope');
        const output = mediaClassifierOutputSchema.parse(readContent(envelope));
        return {
          status: 'completed',
          provider: OPENAI_COMPATIBLE_MEDIA_PROVIDER,
          model: this.options.model,
          latencyMs,
          output,
        };
      } catch {
        return classifierFailure(
          'failed',
          'classifier_invalid_result',
          false,
          latencyMs,
          this.options.model,
        );
      }
    } catch {
      const latencyMs = boundedLatency(startedAt, this.options.nowMs());
      if (controller.signal.aborted) {
        return classifierFailure(
          'timeout',
          'classifier_timeout',
          true,
          latencyMs,
          this.options.model,
        );
      }
      return classifierFailure(
        'retryable_failure',
        'classifier_retry_exhausted',
        true,
        latencyMs,
        this.options.model,
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}

export class OpenAiCompatibleMediaOcrProvider implements MediaOcrProvider {
  private readonly options: ReturnType<typeof validateOptions>;

  constructor(options: OpenAiCompatibleMediaProviderOptions) {
    this.options = validateOptions(options);
  }

  async extractText(input: MediaOcrInput): Promise<MediaOcrProviderResult> {
    const startedAt = this.options.nowMs();
    if (!validAttempt(input.attempt)) {
      return ocrFailure(
        'failed',
        'ocr_non_retryable_failure',
        false,
        boundedLatency(startedAt, this.options.nowMs()),
        this.options.model,
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const response = await this.options.fetchImpl(this.options.endpoint, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.options.apiKey}`,
          'content-type': 'application/json',
        },
        body: buildRequestBody(
          this.options.model,
          ocrSystemPrompt,
          JSON.stringify({
            schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
            parserVersion: MEDIA_OCR_PARSER_VERSION,
            width: input.width,
            height: input.height,
            attempt: input.attempt,
          }),
          imageDataUrl(input),
        ),
        signal: controller.signal,
      });
      const responseText = await response.text();
      const latencyMs = boundedLatency(startedAt, this.options.nowMs());

      if (!response.ok) {
        const retryable = RETRYABLE_HTTP_STATUSES.has(response.status);
        return ocrFailure(
          retryable ? 'retryable_failure' : 'failed',
          retryable ? 'ocr_retry_exhausted' : 'ocr_non_retryable_failure',
          retryable,
          latencyMs,
          this.options.model,
        );
      }

      try {
        const envelope = JSON.parse(responseText) as unknown;
        if (!isRecord(envelope)) throw new Error('invalid_envelope');
        const output = mediaOcrOutputSchema.parse(readContent(envelope));
        return {
          status: 'completed',
          provider: OPENAI_COMPATIBLE_MEDIA_PROVIDER,
          model: this.options.model,
          latencyMs,
          output,
        };
      } catch {
        return ocrFailure(
          'failed',
          'ocr_invalid_result',
          false,
          latencyMs,
          this.options.model,
        );
      }
    } catch {
      const latencyMs = boundedLatency(startedAt, this.options.nowMs());
      if (controller.signal.aborted) {
        return ocrFailure(
          'timeout',
          'ocr_timeout',
          true,
          latencyMs,
          this.options.model,
        );
      }
      return ocrFailure(
        'retryable_failure',
        'ocr_retry_exhausted',
        true,
        latencyMs,
        this.options.model,
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
