import { afterEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

const testConfig = {
  NODE_ENV: 'production' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/app',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
  CORS_ALLOWLIST: ['https://app.example.com'],
  TRUST_PROXY: true,
};

describe('production CORS behavior', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      if (app) {
        await app.close();
      }
    }
  });

  it('returns CORS headers for an allowed origin preflight', async () => {
    const app = createApp({ config: testConfig });
    apps.push(app);

    const response = await app.inject({
      method: 'OPTIONS',
      url: '/health',
      headers: {
        origin: 'https://app.example.com',
        'access-control-request-method': 'GET',
      },
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(
      'https://app.example.com',
    );
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not add CORS headers for a disallowed origin', async () => {
    const app = createApp({ config: testConfig });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/health',
      headers: {
        origin: 'https://evil.example.com',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
