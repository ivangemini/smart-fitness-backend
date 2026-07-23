import { describe, expect, it, vi } from 'vitest';

import {
  runCoachModelSmoke,
  type CoachModelSmokeReport,
} from './coach-model-smoke.js';
import type { StructuredModelClient } from '../modules/coach/agents/index.js';

const nonce = '11111111-1111-4111-8111-111111111111';

const createClient = (output: unknown): StructuredModelClient => ({
  generateStructured: vi.fn(async () => ({
    provider: 'openai-compatible',
    model: 'staging-model',
    output,
    latencyMs: 125,
    usage: { inputTokens: 42, outputTokens: 9 },
  })),
});

describe('coach model staging smoke', () => {
  it('returns a sanitized readiness report for an exact contract response', async () => {
    const client = createClient({ schemaVersion: 1, ok: true, nonce });

    const report: CoachModelSmokeReport = await runCoachModelSmoke(client, { nonce });

    expect(client.generateStructured).toHaveBeenCalledWith(
      expect.objectContaining({
        agentName: 'provider_staging_smoke',
        promptVersion: 'provider-smoke-v1',
        input: { schemaVersion: 1, ok: true, nonce },
      }),
    );
    expect(report).toEqual({
      status: 'ok',
      provider: 'openai-compatible',
      model: 'staging-model',
      latencyMs: 125,
      inputTokens: 42,
      outputTokens: 9,
    });
  });

  it('rejects malformed output without exposing provider content', async () => {
    const client = createClient({ ok: true, nonce, extra: 'do not expose' });

    await expect(runCoachModelSmoke(client, { nonce })).rejects.toMatchObject({
      code: 'MODEL_PROVIDER_SMOKE_OUTPUT_INVALID',
      retryable: false,
      details: { issueCount: 2 },
    });
  });

  it('rejects a valid-shaped response with the wrong nonce', async () => {
    const client = createClient({
      schemaVersion: 1,
      ok: true,
      nonce: '22222222-2222-4222-8222-222222222222',
    });

    await expect(runCoachModelSmoke(client, { nonce })).rejects.toMatchObject({
      code: 'MODEL_PROVIDER_SMOKE_OUTPUT_INVALID',
      retryable: false,
    });
  });
});
