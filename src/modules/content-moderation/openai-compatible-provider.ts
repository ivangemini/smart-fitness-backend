import type {
  TextModerationInput,
  TextModerationProviderResult,
} from './contracts.js';
import type { ContentModerationProvider } from './provider.js';

export type OpenAiCompatibleContentModerationProviderOptions = {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
};

type ProviderEnvelope = {
  choices?: unknown;
};

const RETRYABLE_HTTP_STATUSES = new Set([
  408, 409, 425, 429, 500, 502, 503, 504,
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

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

const systemPrompt = `You are a signal classifier for a fitness social network.
Return JSON only. Do not decide whether content is published.
Use schemaVersion 1 and policyVersion "social-text-v1".
Return a categories array containing only relevant categories. Each item must contain:
category, confidence (none|low|medium|high), severity (none|low|medium|high|critical), and bounded reasonCodes.
Allowed categories: sexual_explicit, nudity, possible_minor_safety, graphic_violence, hate, harassment, self_harm, personal_data, spam_or_scam, dangerous_fitness_or_medical_content.
Allowed reasonCodes: prohibited_username, excessive_links, obvious_spam_pattern, excessive_repetition, explicit_sexual_content, sexual_solicitation, possible_minor_sexual_safety, graphic_violent_content, hateful_or_dehumanizing_content, targeted_harassment, self_harm_encouragement, personal_data_exposure, scam_or_impersonation, dangerous_medical_instruction, dangerous_fitness_instruction, ambiguous_sensitive_context.
Ordinary discussion of exercise, nutrition, body composition, discomfort, sportswear, or progress must not be flagged without prohibited context.
Do not infer a precise age. possible_minor_safety is only a conservative signal.
Do not include explanations, quotations, hidden reasoning, or fields outside the schema.`;

export class OpenAiCompatibleContentModerationProvider implements ContentModerationProvider {
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAiCompatibleContentModerationProviderOptions) {
    const baseUrl = options.baseUrl.trim().replace(/\/+$/, '');
    if (!baseUrl || !options.apiKey.trim() || !options.model.trim()) {
      throw new Error(
        'Content moderation provider configuration is incomplete',
      );
    }
    if (!Number.isInteger(options.timeoutMs) || options.timeoutMs <= 0) {
      throw new Error('Content moderation timeout must be a positive integer');
    }
    this.endpoint = `${baseUrl}/chat/completions`;
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim();
    this.timeoutMs = options.timeoutMs;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async moderateText(
    input: TextModerationInput,
  ): Promise<TextModerationProviderResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const startedAt = Date.now();

    try {
      const response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0,
          max_tokens: 900,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: JSON.stringify({
                schemaVersion: input.schemaVersion,
                policyVersion: input.policyVersion,
                surface: input.surface,
                attempt: input.attempt,
                text: input.analysisText,
              }),
            },
          ],
        }),
        signal: controller.signal,
      });
      const responseText = await response.text();
      const latencyMs = Math.max(0, Date.now() - startedAt);

      if (!response.ok) {
        const retryable = RETRYABLE_HTTP_STATUSES.has(response.status);
        return {
          status: retryable ? 'retryable_failure' : 'failed',
          failureCode: retryable
            ? 'provider_retry_exhausted'
            : 'provider_non_retryable_failure',
          retryable,
          latencyMs,
          provider: 'openai-compatible',
          model: this.model,
        };
      }

      try {
        const envelope = JSON.parse(responseText) as unknown;
        if (!isRecord(envelope)) throw new Error('invalid_envelope');
        return {
          status: 'completed',
          provider: 'openai-compatible',
          model: this.model,
          latencyMs,
          output: readContent(envelope),
        };
      } catch {
        return {
          status: 'retryable_failure',
          failureCode: 'provider_invalid_result',
          retryable: true,
          latencyMs,
          provider: 'openai-compatible',
          model: this.model,
        };
      }
    } catch {
      const latencyMs = Math.max(0, Date.now() - startedAt);
      if (controller.signal.aborted) {
        return {
          status: 'timeout',
          failureCode: 'provider_timeout',
          retryable: true,
          latencyMs,
          provider: 'openai-compatible',
          model: this.model,
        };
      }
      return {
        status: 'retryable_failure',
        failureCode: 'provider_retry_exhausted',
        retryable: true,
        latencyMs,
        provider: 'openai-compatible',
        model: this.model,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
