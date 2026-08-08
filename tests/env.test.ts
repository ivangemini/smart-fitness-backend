import { describe, expect, it } from 'vitest';

import { loadEnv } from '../src/config/env.js';

const productionEnv = (overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  NODE_ENV: 'production',
  PORT: '3000',
  HOST: '0.0.0.0',
  DATABASE_URL: 'postgresql://user:pass@postgres:5432/app',
  LOG_LEVEL: 'info',
  AUTH_ACCESS_TOKEN_SECRET: 'a'.repeat(32),
  AUTH_REFRESH_TOKEN_SECRET: 'b'.repeat(32),
  AUTH_ISSUER: 'smart-fitness-backend',
  AUTH_AUDIENCE: 'smart-fitness-backend',
  ...overrides,
});

describe('production env validation', () => {
  it('parses CORS allowlist and trusted proxy settings with export delivery disabled', () => {
    const env = loadEnv(
      productionEnv({
        CORS_ALLOWLIST: 'https://app.example.com, https://www.example.com',
        TRUST_PROXY: '10.0.0.1, 10.0.0.2',
      }),
    );

    expect(env.CORS_ALLOWLIST).toEqual([
      'https://app.example.com',
      'https://www.example.com',
    ]);
    expect(env.TRUST_PROXY).toEqual(['10.0.0.1', '10.0.0.2']);
    expect(env.DATA_ACCESS_EXPORT_DELIVERY_ENABLED).toBe(false);
    expect(env.APP_VERSION).toBeTruthy();
  });

  it('allows explicit export delivery only outside production for source composition tests', () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://user:pass@postgres:5432/app',
      AUTH_ACCESS_TOKEN_SECRET: 'a'.repeat(32),
      AUTH_REFRESH_TOKEN_SECRET: 'b'.repeat(32),
      DATA_ACCESS_EXPORT_DELIVERY_ENABLED: 'true',
    });

    expect(env.DATA_ACCESS_EXPORT_DELIVERY_ENABLED).toBe(true);
  });

  it('rejects production export delivery activation', () => {
    expect(() =>
      loadEnv(
        productionEnv({
          DATA_ACCESS_EXPORT_DELIVERY_ENABLED: 'true',
        }),
      ),
    ).toThrow(/DATA_ACCESS_EXPORT_DELIVERY_ENABLED/u);
  });

  it('rejects weak auth secrets', () => {
    expect(() =>
      loadEnv(
        productionEnv({
          AUTH_ACCESS_TOKEN_SECRET: 'too-short',
        }),
      ),
    ).toThrow();
  });
});
