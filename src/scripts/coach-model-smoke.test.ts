import { describe, expect, it, vi } from 'vitest';

import {
  loadCoachModelSmokeConfig,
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
  it('loads a provider-neutral default model for the isolated smoke check', () => {
    expect(
      loadCoachModelSmokeConfig({
        COACH_MODEL_ENABLED: 'true',
        COACH_MODEL_PROVIDER: 'openai_compatible',
        COACH_MODEL_BASE_URL: 'https://model.example.com/v1',
        COACH_MODEL_API_KEY: 'server-only-secret',
        COACH_MODEL_DEFAULT_MODEL: 'staging-model',
      }),
    ).toMatchObject({
      COACH_MODEL_DEFAULT_MODEL: 'staging-model',
      COACH_MODEL_TIMEOUT_MS: 20_000,
      COACH_MODEL_MAX_OUTPUT_TOKENS: 256,
    });
  });

  it('returns a sanitized readiness report for an exact contract response', async () => {
    const client = createClient({ schemaVersion: 1, ok: true, nonce });

    const report: CoachModelSmokeReport = await runCoachModelSmoke(client, {
      nonce,
    });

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
