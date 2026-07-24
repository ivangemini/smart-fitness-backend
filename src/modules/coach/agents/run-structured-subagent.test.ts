import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';

import {
  runStructuredSubagent,
  STRUCTURED_SUBAGENT_REJECTED_CODE,
} from './run-structured-subagent.js';
import {
  StructuredModelClientError,
  type StructuredModelClient,
} from './structured-model-client.js';

const outputSchema = z
  .object({
    status: z.literal('ready'),
    value: z.number().int().positive(),
  })
  .strict();

const definition = {
  name: 'test-agent',
  modelProfile: 'nutrition' as const,
  schemaVersion: 'test-output-v1',
  promptVersion: 'test-prompt-v1',
  systemPrompt: 'Return only the requested structured result.',
  outputSchema,
};

const response = (output: unknown, latencyMs = 10) => ({
  provider: 'fixture',
  model: 'fixture-model',
  output,
  latencyMs,
  usage: { inputTokens: 10, outputTokens: 5 },
});

describe('structured subagent runner', () => {
  it('returns a valid structured result on the first attempt', async () => {
    const generateStructured = vi.fn(async () =>
      response({ status: 'ready', value: 2 }),
    );
    const client = { generateStructured } as StructuredModelClient;

    const result = await runStructuredSubagent({
      client,
      definition,
      context: { metric: 1 },
    });

    expect(result).toEqual({
      output: { status: 'ready', value: 2 },
      provider: 'fixture',
      model: 'fixture-model',
      attempts: 1,
      latencyMs: 10,
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    expect(generateStructured).toHaveBeenCalledTimes(1);
    expect(generateStructured).toHaveBeenCalledWith(
      expect.objectContaining({
        attempt: 1,
        modelProfile: 'nutrition',
        validationIssues: [],
      }),
    );
  });

  it('passes typed validation issues and model profile into a bounded repair attempt', async () => {
    const generateStructured = vi
      .fn()
      .mockResolvedValueOnce(response({ status: 'ready', value: 'invalid' }, 7))
      .mockResolvedValueOnce(response({ status: 'ready', value: 3 }, 11));
    const client = { generateStructured } as StructuredModelClient;

    const result = await runStructuredSubagent({
      client,
      definition,
      context: { metric: 1 },
    });

    expect(result.attempts).toBe(2);
    expect(result.latencyMs).toBe(18);
    expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 10 });
    expect(generateStructured.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        attempt: 2,
        modelProfile: 'nutrition',
        validationIssues: [
          expect.objectContaining({ path: 'value', code: 'invalid_type' }),
        ],
      }),
    );
  });

  it('rejects after three invalid structured outputs', async () => {
    const generateStructured = vi.fn(async () =>
      response({ status: 'ready', value: 'invalid' }),
    );
    const client = { generateStructured } as StructuredModelClient;

    await expect(
      runStructuredSubagent({
        client,
        definition,
        context: {},
      }),
    ).rejects.toMatchObject({
      code: STRUCTURED_SUBAGENT_REJECTED_CODE,
      agentName: 'test-agent',
      attempts: 3,
      issues: [expect.objectContaining({ path: 'value' })],
    });
    expect(generateStructured).toHaveBeenCalledTimes(3);
  });

  it('retries an explicitly retryable provider error', async () => {
    const generateStructured = vi
      .fn()
      .mockRejectedValueOnce(
        new StructuredModelClientError({
          code: 'PROVIDER_RATE_LIMITED',
          message: 'Rate limited',
          retryable: true,
        }),
      )
      .mockResolvedValueOnce(response({ status: 'ready', value: 4 }));
    const client = { generateStructured } as StructuredModelClient;

    const result = await runStructuredSubagent({
      client,
      definition,
      context: {},
    });

    expect(result.attempts).toBe(2);
    expect(generateStructured).toHaveBeenCalledTimes(2);
  });

  it('does not retry a non-retryable provider error', async () => {
    const providerError = new StructuredModelClientError({
      code: 'PROVIDER_AUTH_INVALID',
      message: 'Invalid provider credentials',
      retryable: false,
    });
    const generateStructured = vi.fn(async () => {
      throw providerError;
    });
    const client = { generateStructured } as StructuredModelClient;

    await expect(
      runStructuredSubagent({
        client,
        definition,
        context: {},
      }),
    ).rejects.toBe(providerError);
    expect(generateStructured).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid retry budgets before calling the provider', async () => {
    const generateStructured = vi.fn();
    const client = { generateStructured } as unknown as StructuredModelClient;

    await expect(
      runStructuredSubagent({
        client,
        definition: { ...definition, maxAttempts: 4 },
        context: {},
      }),
    ).rejects.toThrow('maxAttempts must be an integer from 1 to 3');
    expect(generateStructured).not.toHaveBeenCalled();
  });
});
