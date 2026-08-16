import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { loadEnv } from './env.js';

const baseEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'access-secret-that-is-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'refresh-secret-that-is-at-least-32-characters',
} satisfies NodeJS.ProcessEnv;

describe('Labs interpretation environment', () => {
  it('remains disabled by default', () => {
    expect(loadEnv(baseEnv).LAB_INTERPRETATION_ENABLED).toBe(false);
  });

  it('rejects interpretation activation without the structured model runtime', () => {
    expect(() =>
      loadEnv({
        ...baseEnv,
        LAB_INTERPRETATION_ENABLED: 'true',
      }),
    ).toThrow(ZodError);

    try {
      loadEnv({
        ...baseEnv,
        LAB_INTERPRETATION_ENABLED: 'true',
      });
    } catch (error) {
      expect(error).toBeInstanceOf(ZodError);
      expect(
        (error as ZodError).issues.some(
          (issue) => issue.path.join('.') === 'LAB_INTERPRETATION_ENABLED',
        ),
      ).toBe(true);
    }
  });

  it('accepts explicit activation when the structured model runtime is configured', () => {
    const env = loadEnv({
      ...baseEnv,
      LAB_INTERPRETATION_ENABLED: 'true',
      COACH_MODEL_ENABLED: 'true',
      COACH_MODEL_BASE_URL: 'https://model.example.com/v1',
      COACH_MODEL_API_KEY: 'server-only-secret',
      COACH_MODEL_DEFAULT_MODEL: 'default-model',
    });

    expect(env.LAB_INTERPRETATION_ENABLED).toBe(true);
    expect(env.COACH_MODEL_ENABLED).toBe(true);
  });
});
