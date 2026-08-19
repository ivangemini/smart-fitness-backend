import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.js';

const requiredEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://smart_fitness:test@127.0.0.1:5432/smart_fitness',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
};

describe('admin environment configuration', () => {
  it('fails closed by default', () => {
    const config = loadEnv(requiredEnv);
    expect(config.ADMIN_CONSOLE_ENABLED).toBe(false);
    expect(config.ADMIN_USER_EMAILS).toEqual([]);
  });

  it('normalizes the explicit operator allowlist', () => {
    const config = loadEnv({
      ...requiredEnv,
      ADMIN_CONSOLE_ENABLED: 'true',
      ADMIN_USER_EMAILS: ' Owner@Peptonio.com, support@peptonio.com ',
    });

    expect(config.ADMIN_CONSOLE_ENABLED).toBe(true);
    expect(config.ADMIN_USER_EMAILS).toEqual([
      'owner@peptonio.com',
      'support@peptonio.com',
    ]);
  });

  it('rejects malformed configured operator emails', () => {
    expect(() =>
      loadEnv({
        ...requiredEnv,
        ADMIN_CONSOLE_ENABLED: 'true',
        ADMIN_USER_EMAILS: 'not-an-email',
      }),
    ).toThrow();
  });
});
