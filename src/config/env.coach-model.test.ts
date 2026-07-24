import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { loadEnv } from './env.js';

const baseEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'access-secret-that-is-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'refresh-secret-that-is-at-least-32-characters',
} satisfies NodeJS.ProcessEnv;

describe('coach model environment', () => {
  it('keeps the provider disabled by default without requiring credentials', () => {
    const env = loadEnv(baseEnv);

    expect(env.COACH_MODEL_ENABLED).toBe(false);
    expect(env.COACH_MODEL_PROVIDER).toBe('openai_compatible');
    expect(env.COACH_MODEL_BASE_URL).toBeUndefined();
    expect(env.COACH_MODEL_API_KEY).toBeUndefined();
    expect(env.COACH_MODEL_DEFAULT_MODEL).toBeUndefined();
    expect(env.COACH_NUTRITION_MODEL).toBeUndefined();
    expect(env.COACH_STRENGTH_MODEL).toBeUndefined();
    expect(env.COACH_COMBINED_MODEL).toBeUndefined();
  });

  it('treats blank disabled provider values as unconfigured', () => {
    const env = loadEnv({
      ...baseEnv,
      COACH_MODEL_ENABLED: 'false',
      COACH_MODEL_BASE_URL: '',
      COACH_MODEL_API_KEY: '',
      COACH_MODEL_DEFAULT_MODEL: '',
      COACH_NUTRITION_MODEL: '',
      COACH_STRENGTH_MODEL: '',
      COACH_COMBINED_MODEL: '',
    });

    expect(env).toMatchObject({
      COACH_MODEL_ENABLED: false,
      COACH_MODEL_BASE_URL: undefined,
      COACH_MODEL_API_KEY: undefined,
      COACH_MODEL_DEFAULT_MODEL: undefined,
      COACH_NUTRITION_MODEL: undefined,
      COACH_STRENGTH_MODEL: undefined,
      COACH_COMBINED_MODEL: undefined,
    });
  });

  it('requires provider transport and a provider-neutral default model when enabled', () => {
    try {
      loadEnv({ ...baseEnv, COACH_MODEL_ENABLED: 'true' });
      throw new Error('Expected coach model environment validation to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(ZodError);
      const paths = (error as ZodError).issues.map((issue) =>
        issue.path.join('.'),
      );
      expect(paths).toEqual(
        expect.arrayContaining([
          'COACH_MODEL_BASE_URL',
          'COACH_MODEL_API_KEY',
          'COACH_MODEL_DEFAULT_MODEL',
        ]),
      );
      expect(paths).not.toContain('COACH_NUTRITION_MODEL');
      expect(paths).not.toContain('COACH_STRENGTH_MODEL');
      expect(paths).not.toContain('COACH_COMBINED_MODEL');
    }
  });

  it('parses a complete enabled provider configuration with domain overrides', () => {
    const env = loadEnv({
      ...baseEnv,
      COACH_MODEL_ENABLED: 'true',
      COACH_MODEL_PROVIDER: 'openai_compatible',
      COACH_MODEL_BASE_URL: 'https://model.example.com/v1',
      COACH_MODEL_API_KEY: 'server-only-secret',
      COACH_MODEL_DEFAULT_MODEL: 'default-model',
      COACH_NUTRITION_MODEL: 'nutrition-model',
      COACH_STRENGTH_MODEL: 'strength-model',
      COACH_COMBINED_MODEL: 'combined-model',
      COACH_MODEL_TIMEOUT_MS: '15000',
      COACH_MODEL_MAX_OUTPUT_TOKENS: '1600',
    });

    expect(env).toMatchObject({
      COACH_MODEL_ENABLED: true,
      COACH_MODEL_PROVIDER: 'openai_compatible',
      COACH_MODEL_BASE_URL: 'https://model.example.com/v1',
      COACH_MODEL_API_KEY: 'server-only-secret',
      COACH_MODEL_DEFAULT_MODEL: 'default-model',
      COACH_NUTRITION_MODEL: 'nutrition-model',
      COACH_STRENGTH_MODEL: 'strength-model',
      COACH_COMBINED_MODEL: 'combined-model',
      COACH_MODEL_TIMEOUT_MS: 15_000,
      COACH_MODEL_MAX_OUTPUT_TOKENS: 1_600,
    });
  });
});
