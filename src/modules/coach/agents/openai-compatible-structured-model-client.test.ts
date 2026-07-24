import { describe, expect, it, vi } from 'vitest';

import { OpenAiCompatibleStructuredModelClient } from './openai-compatible-structured-model-client.js';
import { StructuredModelClientError } from './structured-model-client.js';

const request = {
  agentName: 'nutrition-strategy-agent',
  schemaVersion: 'nutrition-strategy-v1',
  promptVersion: 'nutrition-strategy-prompt-v1',
  systemPrompt: 'Return only JSON.',
  input: { permissibleCalories: { min: 2_100, max: 2_300 } },
  attempt: 2,
  validationIssues: [
    {
      path: 'calorieTarget',
      code: 'NUTRITION_STRATEGY_CALORIES_OUTSIDE_RANGE',
      message: 'Calories are outside the deterministic range.',
    },
  ],
};

const createClient = (fetchImpl: typeof fetch) =>
  new OpenAiCompatibleStructuredModelClient({
    baseUrl: 'https://model.example.com/v1/',
    apiKey: 'server-only-secret',
    model: 'nutrition-model',
    timeoutMs: 5_000,
    maxOutputTokens: 1_200,
    fetchImpl,
  });

const successfulResponse = () =>
  new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              schemaVersion: 'nutrition-strategy-v1',
              calorieTarget: 2_200,
            }),
          },
        },
      ],
      usage: { prompt_tokens: 120, completion_tokens: 55 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

describe('OpenAiCompatibleStructuredModelClient', () => {
  it('sends a bounded structured request and parses JSON content', async () => {
    const fetchImpl = vi.fn(async () =>
      successfulResponse(),
    ) as unknown as typeof fetch;
    const client = createClient(fetchImpl);

    const result = await client.generateStructured(request);

    expect(result).toMatchObject({
      provider: 'openai-compatible',
      model: 'nutrition-model',
      output: {
        schemaVersion: 'nutrition-strategy-v1',
        calorieTarget: 2_200,
      },
      usage: { inputTokens: 120, outputTokens: 55 },
    });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const [url, init] = vi.mocked(fetchImpl).mock.calls[0] ?? [];
    expect(url).toBe('https://model.example.com/v1/chat/completions');
    expect(init).toEqual(
      expect.objectContaining({
        method: 'POST',
        headers: {
          authorization: 'Bearer server-only-secret',
          'content-type': 'application/json',
        },
      }),
    );

    const body = JSON.parse(String(init?.body)) as {
      model: string;
      temperature: number;
      max_tokens: number;
      response_format: { type: string };
      messages: Array<{ role: string; content: string }>;
    };
    expect(body).toMatchObject({
      model: 'nutrition-model',
      temperature: 0,
      max_tokens: 1_200,
      response_format: { type: 'json_object' },
    });
    expect(JSON.parse(body.messages[1]?.content ?? '{}')).toEqual({
      schemaVersion: request.schemaVersion,
      promptVersion: request.promptVersion,
      attempt: 2,
      validationIssues: request.validationIssues,
      input: request.input,
    });
  });

  it('uses a request-based model resolver for domain overrides', async () => {
    const fetchImpl = vi.fn(async () =>
      successfulResponse(),
    ) as unknown as typeof fetch;
    const client = new OpenAiCompatibleStructuredModelClient({
      baseUrl: 'https://model.example.com/v1',
      apiKey: 'server-only-secret',
      model: (modelRequest) =>
        modelRequest.modelProfile === 'strength'
          ? 'strength-model'
          : 'default-model',
      timeoutMs: 5_000,
      maxOutputTokens: 1_200,
      fetchImpl,
    });

    const result = await client.generateStructured({
      ...request,
      agentName: 'strength-strategy-agent',
      modelProfile: 'strength',
    });

    expect(result.model).toBe('strength-model');
    const [, init] = vi.mocked(fetchImpl).mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body)) as { model: string };
    expect(body.model).toBe('strength-model');
  });

  it('rejects an empty resolved model without calling the provider', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const client = new OpenAiCompatibleStructuredModelClient({
      baseUrl: 'https://model.example.com/v1',
      apiKey: 'server-only-secret',
      model: () => '',
      timeoutMs: 5_000,
      maxOutputTokens: 1_200,
      fetchImpl,
    });

    await expect(client.generateStructured(request)).rejects.toMatchObject({
      code: 'MODEL_PROVIDER_MODEL_UNAVAILABLE',
      retryable: false,
      details: { modelProfile: 'default' },
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('returns non-JSON content to the schema repair loop instead of trusting it', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'not valid json' } }],
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch;

    await expect(
      createClient(fetchImpl).generateStructured(request),
    ).resolves.toMatchObject({
      output: 'not valid json',
    });
  });

  it('marks rate limits as retryable without exposing the API key', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { message: 'rate limited' } }), {
          status: 429,
        }),
    ) as unknown as typeof fetch;

    await expect(
      createClient(fetchImpl).generateStructured(request),
    ).rejects.toMatchObject({
      code: 'MODEL_PROVIDER_HTTP_429',
      retryable: true,
      details: {
        status: 429,
      },
    });

    try {
      await createClient(fetchImpl).generateStructured(request);
    } catch (error) {
      expect(error).toBeInstanceOf(StructuredModelClientError);
      expect(JSON.stringify(error)).not.toContain('server-only-secret');
    }
  });

  it('does not retry authentication failures', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('unauthorized', { status: 401 }),
    ) as unknown as typeof fetch;

    await expect(
      createClient(fetchImpl).generateStructured(request),
    ).rejects.toMatchObject({
      code: 'MODEL_PROVIDER_HTTP_401',
      retryable: false,
    });
  });

  it('classifies aborted requests as retryable timeouts', async () => {
    const fetchImpl = vi.fn(
      (_url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    ) as unknown as typeof fetch;
    const client = new OpenAiCompatibleStructuredModelClient({
      baseUrl: 'https://model.example.com/v1',
      apiKey: 'server-only-secret',
      model: 'nutrition-model',
      timeoutMs: 1,
      maxOutputTokens: 1_200,
      fetchImpl,
    });

    await expect(client.generateStructured(request)).rejects.toMatchObject({
      code: 'MODEL_PROVIDER_TIMEOUT',
      retryable: true,
    });
  });
});
