import { afterEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL:
    'postgresql://postgres:postgres@localhost:5432/smart_fitness_backend_test',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

describe('GET /health', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      if (app) {
        await app.close();
      }
    }
  });

  it('returns status, uptime, version, and timestamp', async () => {
    const app = createApp({ config: testConfig });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/health' });
    const body = response.json() as {
      status: string;
      uptime: number;
      version: string;
      timestamp: string;
    };

    expect(response.statusCode).toBe(200);
    expect(body.status).toBe('ok');
    expect(typeof body.uptime).toBe('number');
    expect(body.version).toBe('1.0.0-test');
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  });
});
