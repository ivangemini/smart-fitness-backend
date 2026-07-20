import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import { FatSecretProvider } from '../src/services/foods/index.js';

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
    vi.restoreAllMocks();
    vi.unstubAllGlobals();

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

  it('does not attempt a token request without FatSecret credentials', async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchSpy);
    const app = createApp({
      config: {
        ...testConfig,
        FATSECRET_CLIENT_ID: undefined,
        FATSECRET_CLIENT_SECRET: undefined,
        FATSECRET_SCOPE: 'basic',
        FATSECRET_TOKEN_URL: 'https://oauth.fatsecret.test/connect/token',
        FATSECRET_API_BASE_URL: 'https://platform.fatsecret.test/rest/server.api',
      },
    });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/foods/search?q=chicken' });

    expect(response.statusCode).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('does not expose FatSecret secrets or tokens in responses', async () => {
    const secret = 'test-fatsecret-secret';
    const accessToken = 'test-access-token';
    const fetchSpy = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/connect/token')) {
        return new Response(JSON.stringify({ access_token: accessToken, expires_in: 3600, token_type: 'Bearer' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({
          foods: {
            food: [
              {
                food_id: '123',
                food_name: 'Chicken Breast',
                food_description: 'Per 100g - Calories: 165kcal | Fat: 3.60g | Carbs: 0.00g | Protein: 31.00g',
                food_url: 'https://www.fatsecret.com/calories-nutrition/generic/chicken-breast',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchSpy);
    const app = createApp({
      config: {
        ...testConfig,
        FATSECRET_CLIENT_ID: 'test-client-id',
        FATSECRET_CLIENT_SECRET: secret,
        FATSECRET_SCOPE: 'basic',
        FATSECRET_TOKEN_URL: 'https://oauth.fatsecret.test/connect/token',
        FATSECRET_API_BASE_URL: 'https://platform.fatsecret.test/rest/server.api',
      },
    });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/foods/search?q=chicken' });
    const rawBody = response.body;

    expect(response.statusCode).toBe(200);
    expect(rawBody).not.toContain(secret);
    expect(rawBody).not.toContain(accessToken);
    expect(rawBody).not.toContain('client_secret');
    expect(rawBody).not.toContain('access_token');
  });

  it('maps a mocked FatSecret search response into FoodItem DTOs', async () => {
    const provider = new FatSecretProvider({
      apiBaseUrl: 'https://platform.fatsecret.test/rest/server.api',
      oauthClient: { getAccessToken: async () => 'provider-token' },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            foods: {
              food: {
                food_id: '456',
                food_name: 'Greek Yogurt',
                brand_name: 'Example Brand',
                food_description: 'Per 100g - Calories: 59kcal | Fat: 0.40g | Carbs: 3.60g | Protein: 10.00g',
                food_url: 'https://www.fatsecret.com/calories-nutrition/example/greek-yogurt',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const results = await provider.search('yogurt');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      id: 'fatsecret:456',
      source: {
        provider: 'fatsecret',
        sourceId: '456',
      },
      name: 'Greek Yogurt',
      brand: 'Example Brand',
      servingBase: '100g',
      nutrientsPer100g: {
        calories: 59,
        protein: 10,
        carbs: 3.6,
        fat: 0.4,
      },
      verified: false,
      attribution: {
        provider: 'fatsecret',
      },
    });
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
