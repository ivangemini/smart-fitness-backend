import {
  StructuredModelClientError,
  type StructuredModelClient,
  type StructuredModelRequest,
  type StructuredModelResponse,
  type StructuredModelUsage,
} from './structured-model-client.js';

export type StructuredModelResolver = (
  request: StructuredModelRequest,
) => string;

export type OpenAiCompatibleStructuredModelClientOptions = {
  baseUrl: string;
  apiKey: string;
  model: string | StructuredModelResolver;
  timeoutMs: number;
  maxOutputTokens: number;
  fetchImpl?: typeof fetch;
};

type ProviderEnvelope = {
  choices?: unknown;
  usage?: unknown;
};

const RETRYABLE_HTTP_STATUSES = new Set([
  408, 409, 425, 429, 500, 502, 503, 504,
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const normalizeBaseUrl = (value: string): string =>
  value.trim().replace(/\/+$/, '');

const readFiniteNonnegativeInteger = (
  record: Record<string, unknown>,
  key: string,
): number | undefined => {
  const value = record[key];
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : undefined;
};

const readUsage = (value: unknown): StructuredModelUsage | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }

  const inputTokens = readFiniteNonnegativeInteger(value, 'prompt_tokens');
  const outputTokens = readFiniteNonnegativeInteger(value, 'completion_tokens');
  if (inputTokens === undefined && outputTokens === undefined) {
    return undefined;
  }

  return {
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
  };
};

const readMessageContent = (envelope: ProviderEnvelope): string => {
  if (!Array.isArray(envelope.choices) || envelope.choices.length === 0) {
    throw new StructuredModelClientError({
      code: 'MODEL_PROVIDER_RESPONSE_INVALID',
      message: 'Model provider response did not include a choice',
      retryable: true,
    });
  }

  const firstChoice = envelope.choices[0];
  if (!isRecord(firstChoice) || !isRecord(firstChoice.message)) {
    throw new StructuredModelClientError({
      code: 'MODEL_PROVIDER_RESPONSE_INVALID',
      message: 'Model provider response did not include a message',
      retryable: true,
    });
  }

  const content = firstChoice.message.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new StructuredModelClientError({
      code: 'MODEL_PROVIDER_RESPONSE_INVALID',
      message: 'Model provider response did not include text content',
      retryable: true,
    });
  }

  return content.trim();
};

const parseStructuredContent = (content: string): unknown => {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    return content;
  }
};

export class OpenAiCompatibleStructuredModelClient implements StructuredModelClient {
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly resolveModel: StructuredModelResolver;
  private readonly timeoutMs: number;
  private readonly maxOutputTokens: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAiCompatibleStructuredModelClientOptions) {
    const baseUrl = normalizeBaseUrl(options.baseUrl);
    if (!baseUrl || !options.apiKey.trim()) {
      throw new Error(
        'OpenAI-compatible model client requires baseUrl and apiKey',
      );
    }
    if (typeof options.model === 'string' && !options.model.trim()) {
      throw new Error('OpenAI-compatible model client requires a model');
    }
    if (!Number.isInteger(options.timeoutMs) || options.timeoutMs <= 0) {
      throw new Error(
        'OpenAI-compatible model timeout must be a positive integer',
      );
    }
    if (
      !Number.isInteger(options.maxOutputTokens) ||
      options.maxOutputTokens <= 0
    ) {
      throw new Error(
        'OpenAI-compatible max output tokens must be a positive integer',
      );
    }

    this.endpoint = `${baseUrl}/chat/completions`;
    this.apiKey = options.apiKey.trim();
    this.resolveModel =
      typeof options.model === 'string'
        ? () => options.model as string
        : options.model;
    this.timeoutMs = options.timeoutMs;
    this.maxOutputTokens = options.maxOutputTokens;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async generateStructured(
    request: StructuredModelRequest,
  ): Promise<StructuredModelResponse> {
    const model = this.resolveModel(request).trim();
    if (!model) {
      throw new StructuredModelClientError({
        code: 'MODEL_PROVIDER_MODEL_UNAVAILABLE',
        message: 'No model is configured for the requested Coach profile',
        retryable: false,
        details: {
          modelProfile: request.modelProfile ?? 'default',
        },
      });
    }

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
          model,
          temperature: 0,
          max_tokens: this.maxOutputTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: request.systemPrompt },
            {
              role: 'user',
              content: JSON.stringify({
                schemaVersion: request.schemaVersion,
                promptVersion: request.promptVersion,
                attempt: request.attempt,
                validationIssues: request.validationIssues,
                input: request.input,
              }),
            },
          ],
        }),
        signal: controller.signal,
      });
      const responseText = await response.text();

      if (!response.ok) {
        throw new StructuredModelClientError({
          code: `MODEL_PROVIDER_HTTP_${response.status}`,
          message: `Model provider returned HTTP ${response.status}`,
          retryable: RETRYABLE_HTTP_STATUSES.has(response.status),
          details: {
            status: response.status,
            responseSnippet: responseText.slice(0, 500),
          },
        });
      }

      let envelope: ProviderEnvelope;
      try {
        const parsed = JSON.parse(responseText) as unknown;
        if (!isRecord(parsed)) {
          throw new Error('Provider envelope is not an object');
        }
        envelope = parsed;
      } catch {
        throw new StructuredModelClientError({
          code: 'MODEL_PROVIDER_RESPONSE_INVALID',
          message: 'Model provider returned an invalid JSON envelope',
          retryable: true,
        });
      }

      const content = readMessageContent(envelope);
      const usage = readUsage(envelope.usage);

      return {
        provider: 'openai-compatible',
        model,
        output: parseStructuredContent(content),
        latencyMs: Math.max(0, Date.now() - startedAt),
        ...(usage ? { usage } : {}),
      };
    } catch (error) {
      if (error instanceof StructuredModelClientError) {
        throw error;
      }
      if (controller.signal.aborted) {
        throw new StructuredModelClientError({
          code: 'MODEL_PROVIDER_TIMEOUT',
          message: `Model provider request exceeded ${this.timeoutMs} ms`,
          retryable: true,
        });
      }
      throw new StructuredModelClientError({
        code: 'MODEL_PROVIDER_NETWORK_ERROR',
        message:
          error instanceof Error
            ? error.message
            : 'Model provider request failed',
        retryable: true,
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}
