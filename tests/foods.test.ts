import { afterEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/smart_fitness_backend_test',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

describe('foods API', () => {
  const apps: Array<ReturnType<typeof createApp>> = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const app = apps.pop();
      if (app) {
        await app.close();
      }
    }
  });

  it('returns local fixture search results', async () => {
    const app = createApp({ config: testConfig });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/foods/search?q=oats' });
    const body = response.json() as { foods: Array<{ id: string; source: { provider: string }; name: string }> };

    expect(response.statusCode).toBe(200);
    expect(body.foods).toHaveLength(1);
    expect(body.foods[0]).toMatchObject({
      id: 'local:oats',
      source: { provider: 'local' },
      name: 'Oats',
    });
  });

  it('returns 404 for a missing barcode', async () => {
    const app = createApp({ config: testConfig });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/foods/barcode/does-not-exist' });
    const body = response.json() as { error: { code: string; message: string } };

    expect(response.statusCode).toBe(404);
    expect(body.error).toEqual({
      code: 'FOOD_NOT_FOUND',
      message: 'Food not found for barcode',
    });
  });

  it('boots and serves local foods without FatSecret env', async () => {
    const app = createApp({
      config: {
        ...testConfig,
        FATSECRET_CLIENT_ID: undefined,
        FATSECRET_CLIENT_SECRET: undefined,
        FATSECRET_API_BASE_URL: undefined,
      },
    });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/foods/search?q=chicken' });
    const body = response.json() as { foods: Array<{ source: { provider: string } }> };

    expect(response.statusCode).toBe(200);
    expect(body.foods.length).toBeGreaterThan(0);
    expect(body.foods.every((food) => food.source.provider === 'local')).toBe(true);
  });

  it('keeps the response schema stable', async () => {
    const app = createApp({ config: testConfig });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/foods/local:oats' });
    const body = response.json() as Record<string, unknown>;

    expect(response.statusCode).toBe(200);
    expect(Object.keys(body).sort()).toEqual([
      'attribution',
      'barcode',
      'brand',
      'id',
      'name',
      'nutrientsPer100g',
      'servingBase',
      'servings',
      'source',
      'verified',
    ]);
    expect(body).toMatchObject({
      id: 'local:oats',
      source: {
        provider: 'local',
        sourceId: 'oats',
      },
      servingBase: '100g',
      verified: true,
    });
  });
});
