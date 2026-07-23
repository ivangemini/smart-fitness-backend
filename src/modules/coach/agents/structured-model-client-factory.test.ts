import { describe, expect, it } from 'vitest';

import { OpenAiCompatibleStructuredModelClient } from './openai-compatible-structured-model-client.js';
import { createConfiguredStructuredModelClient } from './structured-model-client-factory.js';

describe('createConfiguredStructuredModelClient', () => {
  it('returns undefined while the feature flag is disabled', () => {
    expect(
      createConfiguredStructuredModelClient({
        COACH_MODEL_ENABLED: false,
      }),
    ).toBeUndefined();
  });

  it('requires server-only configuration when enabled', () => {
    expect(() =>
      createConfiguredStructuredModelClient({
        COACH_MODEL_ENABLED: true,
        COACH_MODEL_PROVIDER: 'openai_compatible',
      }),
    ).toThrow('COACH_MODEL_BASE_URL is required');
  });

  it('creates the configured OpenAI-compatible adapter', () => {
    const client = createConfiguredStructuredModelClient({
      COACH_MODEL_ENABLED: true,
      COACH_MODEL_PROVIDER: 'openai_compatible',
      COACH_MODEL_BASE_URL: 'https://model.example.com/v1',
      COACH_MODEL_API_KEY: 'server-only-secret',
      COACH_NUTRITION_MODEL: 'nutrition-model',
      COACH_MODEL_TIMEOUT_MS: 15_000,
      COACH_MODEL_MAX_OUTPUT_TOKENS: 1_600,
    });

    expect(client).toBeInstanceOf(OpenAiCompatibleStructuredModelClient);
  });
});
