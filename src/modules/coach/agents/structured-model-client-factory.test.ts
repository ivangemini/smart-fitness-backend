import { describe, expect, it } from 'vitest';

import { OpenAiCompatibleStructuredModelClient } from './openai-compatible-structured-model-client.js';
import {
  createConfiguredStructuredModelClient,
  resolveConfiguredCoachModel,
} from './structured-model-client-factory.js';

const enabledConfig = {
  COACH_MODEL_ENABLED: true,
  COACH_MODEL_PROVIDER: 'openai_compatible' as const,
  COACH_MODEL_BASE_URL: 'https://model.example.com/v1',
  COACH_MODEL_API_KEY: 'server-only-secret',
  COACH_MODEL_DEFAULT_MODEL: 'default-model',
  COACH_MODEL_TIMEOUT_MS: 15_000,
  COACH_MODEL_MAX_OUTPUT_TOKENS: 1_600,
};

describe('createConfiguredStructuredModelClient', () => {
  it('returns undefined while the feature flag is disabled', () => {
    expect(
      createConfiguredStructuredModelClient({
        COACH_MODEL_ENABLED: false,
      }),
    ).toBeUndefined();
  });

  it('requires server-only transport configuration when enabled', () => {
    expect(() =>
      createConfiguredStructuredModelClient({
        COACH_MODEL_ENABLED: true,
        COACH_MODEL_PROVIDER: 'openai_compatible',
        COACH_MODEL_DEFAULT_MODEL: 'default-model',
      }),
    ).toThrow('COACH_MODEL_BASE_URL is required');
  });

  it('requires a provider-neutral default model when enabled', () => {
    expect(() =>
      createConfiguredStructuredModelClient({
        COACH_MODEL_ENABLED: true,
        COACH_MODEL_PROVIDER: 'openai_compatible',
        COACH_MODEL_BASE_URL: 'https://model.example.com/v1',
        COACH_MODEL_API_KEY: 'server-only-secret',
      }),
    ).toThrow('COACH_MODEL_DEFAULT_MODEL is required');
  });

  it('creates the configured OpenAI-compatible adapter', () => {
    const client = createConfiguredStructuredModelClient(enabledConfig);

    expect(client).toBeInstanceOf(OpenAiCompatibleStructuredModelClient);
  });
});

describe('resolveConfiguredCoachModel', () => {
  it('uses the provider-neutral default without a domain override', () => {
    expect(resolveConfiguredCoachModel(enabledConfig)).toBe('default-model');
    expect(resolveConfiguredCoachModel(enabledConfig, 'combined')).toBe(
      'default-model',
    );
  });

  it('uses optional domain overrides independently', () => {
    const config = {
      ...enabledConfig,
      COACH_NUTRITION_MODEL: 'nutrition-model',
      COACH_STRENGTH_MODEL: 'strength-model',
      COACH_COMBINED_MODEL: 'combined-model',
    };

    expect(resolveConfiguredCoachModel(config, 'nutrition')).toBe(
      'nutrition-model',
    );
    expect(resolveConfiguredCoachModel(config, 'strength')).toBe(
      'strength-model',
    );
    expect(resolveConfiguredCoachModel(config, 'combined')).toBe(
      'combined-model',
    );
  });
});
