import { describe, expect, it } from 'vitest';

import { loadEnv } from '../src/config/env.js';

describe('production env validation', () => {
  it('parses CORS allowlist and trusted proxy settings', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      PORT: '3000',
      HOST: '0.0.0.0',
      DATABASE_URL: 'postgresql://user:pass@postgres:5432/app',
      LOG_LEVEL: 'info',
      AUTH_ACCESS_TOKEN_SECRET: 'a'.repeat(32),
      AUTH_REFRESH_TOKEN_SECRET: 'b'.repeat(32),
      AUTH_ISSUER: 'smart-fitness-backend',
      AUTH_AUDIENCE: 'smart-fitness-backend',
      CORS_ALLOWLIST: 'https://app.example.com, https://www.example.com',
      TRUST_PROXY: '10.0.0.1, 10.0.0.2',
    });

    expect(env.CORS_ALLOWLIST).toEqual([
      'https://app.example.com',
      'https://www.example.com',
    ]);
    expect(env.TRUST_PROXY).toEqual(['10.0.0.1', '10.0.0.2']);
    expect(env.APP_VERSION).toBeTruthy();
  });

  it('rejects weak auth secrets', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        PORT: '3000',
        HOST: '0.0.0.0',
        DATABASE_URL: 'postgresql://user:pass@postgres:5432/app',
        LOG_LEVEL: 'info',
        AUTH_ACCESS_TOKEN_SECRET: 'too-short',
        AUTH_REFRESH_TOKEN_SECRET: 'b'.repeat(32),
      }),
    ).toThrow();
  });
});
