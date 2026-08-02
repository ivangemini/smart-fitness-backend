import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import {
  FatSecretProvider,
  FoodRepository,
  FoodService,
  OpenFoodFactsProvider,
  type FoodItem,
} from '../src/services/foods/index.js';

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL:
    'postgresql://postgres:postgres@localhost:5432/smart_fitness_backend_test',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
  FOOD_CACHE_ENABLED: false,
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

    const response = await app.inject({
      method: 'GET',
      url: '/foods/search?q=oats',
    });
    const body = response.json() as {
      foods: Array<{ id: string; source: { provider: string }; name: string }>;
    };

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

    const response = await app.inject({
      method: 'GET',
      url: '/foods/barcode/does-not-exist',
    });
    const body = response.json() as {
      error: { code: string; message: string };
    };

    expect(response.statusCode).toBe(400);
    expect(body.error).toEqual({
      code: 'INVALID_BARCODE',
      message: 'Unsupported barcode format',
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

    const response = await app.inject({
      method: 'GET',
      url: '/foods/search?q=chicken',
    });
    const body = response.json() as {
      foods: Array<{ source: { provider: string } }>;
    };

    expect(response.statusCode).toBe(200);
    expect(body.foods.length).toBeGreaterThan(0);
    expect(body.foods.every((food) => food.source.provider === 'local')).toBe(
      true,
    );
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
        FATSECRET_API_BASE_URL:
          'https://platform.fatsecret.test/rest/server.api',
      },
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/foods/search?q=chicken',
    });

    expect(response.statusCode).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('does not expose FatSecret secrets or tokens in responses', async () => {
    const secret = 'test-fatsecret-secret';
    const accessToken = 'test-access-token';
    const fetchSpy = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/connect/token')) {
        return new Response(
          JSON.stringify({
            access_token: accessToken,
            expires_in: 3600,
            token_type: 'Bearer',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }

      return new Response(
        JSON.stringify({
          foods: {
            food: [
              {
                food_id: '123',
                food_name: 'Chicken Breast',
                food_description:
                  'Per 100g - Calories: 165kcal | Fat: 3.60g | Carbs: 0.00g | Protein: 31.00g',
                food_url:
                  'https://www.fatsecret.com/calories-nutrition/generic/chicken-breast',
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
        FATSECRET_API_BASE_URL:
          'https://platform.fatsecret.test/rest/server.api',
      },
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/foods/search?q=chicken',
    });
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
                food_description:
                  'Per 100g - Calories: 59kcal | Fat: 0.40g | Carbs: 3.60g | Protein: 10.00g',
                food_url:
                  'https://www.fatsecret.com/calories-nutrition/example/greek-yogurt',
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

  it('returns FatSecret barcode lookup results', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/connect/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'barcode-token',
            expires_in: 3600,
            token_type: 'Bearer',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }

      return new Response(
        JSON.stringify({
          food: {
            food_id: '777',
            food_name: 'Premier Chicken Breast',
            brand_name: 'FatSecret',
            barcode: '0123456789012',
            food_description:
              'Per 100g - Calories: 165kcal | Fat: 3.60g | Carbs: 0.00g | Protein: 31.00g',
            food_url:
              'https://www.fatsecret.com/calories-nutrition/generic/chicken-breast',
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
        FATSECRET_CLIENT_SECRET: 'test-client-secret',
        FATSECRET_SCOPE: 'basic',
        FATSECRET_TOKEN_URL: 'https://oauth.fatsecret.test/connect/token',
        FATSECRET_API_BASE_URL:
          'https://platform.fatsecret.test/rest/server.api',
      },
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/foods/barcode/0123456789012',
    });
    const body = response.json() as {
      id: string;
      source: { provider: string };
      barcode?: string;
      attribution?: { provider: string; text: string; url?: string };
    };

    expect(response.statusCode).toBe(200);
    expect(body).toMatchObject({
      id: 'fatsecret:777',
      source: { provider: 'fatsecret' },
      barcode: '0123456789012',
      attribution: {
        provider: 'fatsecret',
        text: 'Food data provided by FatSecret. Attribution required where displayed.',
        url: 'https://www.fatsecret.com/calories-nutrition/generic/chicken-breast',
      },
    });
  });

  it('returns 404 when FatSecret barcode lookup reports not found', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/connect/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'barcode-token',
            expires_in: 3600,
            token_type: 'Bearer',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }

      return new Response(
        JSON.stringify({
          error: { code: 211, message: 'No food matches the barcode' },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    });
    vi.stubGlobal('fetch', fetchSpy);

    const app = createApp({
      config: {
        ...testConfig,
        FATSECRET_CLIENT_ID: 'test-client-id',
        FATSECRET_CLIENT_SECRET: 'test-client-secret',
        FATSECRET_SCOPE: 'basic',
        FATSECRET_TOKEN_URL: 'https://oauth.fatsecret.test/connect/token',
        FATSECRET_API_BASE_URL:
          'https://platform.fatsecret.test/rest/server.api',
      },
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/foods/barcode/9999999999999',
    });
    const body = response.json() as {
      error: { code: string; message: string };
    };

    expect(response.statusCode).toBe(404);
    expect(body.error).toEqual({
      code: 'FOOD_NOT_FOUND',
      message: 'Food not found',
    });
  });

  it('returns autocomplete suggestions from FatSecret', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/connect/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'autocomplete-token',
            expires_in: 3600,
            token_type: 'Bearer',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }

      return new Response(
        JSON.stringify({
          suggestions: {
            suggestion: ['chicken', 'chicken breast', 'chicken salad'],
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    });
    vi.stubGlobal('fetch', fetchSpy);

    const app = createApp({
      config: {
        ...testConfig,
        FATSECRET_CLIENT_ID: 'test-client-id',
        FATSECRET_CLIENT_SECRET: 'test-client-secret',
        FATSECRET_SCOPE: 'basic',
        FATSECRET_TOKEN_URL: 'https://oauth.fatsecret.test/connect/token',
        FATSECRET_API_BASE_URL:
          'https://platform.fatsecret.test/rest/server.api',
      },
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/foods/autocomplete?q=chi',
    });
    const body = response.json() as { suggestions: string[] };

    expect(response.statusCode).toBe(200);
    expect(body).toEqual({
      suggestions: [
        'Chicken breast',
        'chicken',
        'chicken breast',
        'chicken salad',
      ],
    });
  });

  it('falls back to local autocomplete when FatSecret fails', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/connect/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'autocomplete-token',
            expires_in: 3600,
            token_type: 'Bearer',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }

      return new Response('upstream failure', {
        status: 500,
        headers: { 'Content-Type': 'text/plain' },
      });
    });
    vi.stubGlobal('fetch', fetchSpy);

    const app = createApp({
      config: {
        ...testConfig,
        FATSECRET_CLIENT_ID: 'test-client-id',
        FATSECRET_CLIENT_SECRET: 'test-client-secret',
        FATSECRET_SCOPE: 'basic',
        FATSECRET_TOKEN_URL: 'https://oauth.fatsecret.test/connect/token',
        FATSECRET_API_BASE_URL:
          'https://platform.fatsecret.test/rest/server.api',
      },
    });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/foods/autocomplete?q=oat',
    });
    const body = response.json() as { suggestions: string[] };

    expect(response.statusCode).toBe(200);
    expect(body.suggestions).toContain('Oats');
  });

  it('keeps the response schema stable', async () => {
    const app = createApp({ config: testConfig });
    apps.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/foods/local:oats',
    });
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

describe('food provider cascade and normalization', () => {
  const makeFoodItem = (
    provider: 'fatsecret' | 'openfoodfacts' | 'local' | 'custom',
    sourceId: string,
    barcode: string,
  ): FoodItem => ({
    id: `${provider}:${sourceId}`,
    source: {
      provider,
      sourceId,
    },
    barcode,
    name: `${provider} food`,
    servingBase: '100g',
    nutrientsPer100g: {
      calories: 100,
      protein: 10,
      carbs: 20,
      fat: 5,
    },
    servings: [
      { id: '100g', label: '100 g', quantity: 100, unit: 'g', grams: 100 },
    ],
    verified: provider === 'local',
    ...(provider === 'custom'
      ? {}
      : {
          attribution: {
            provider,
            text: `${provider} attribution`,
          },
        }),
  });

  const createService = (
    overrides: {
      cacheHit?: ReturnType<typeof makeFoodItem> | null;
      cacheSearchResults?: ReturnType<typeof makeFoodItem>[];
      localSearchResults?: ReturnType<typeof makeFoodItem>[];
      fatsecretSearchResults?: ReturnType<typeof makeFoodItem>[];
      openFoodFactsSearchResults?: ReturnType<typeof makeFoodItem>[];
      fatsecretResult?:
        | ReturnType<typeof makeFoodItem>
        | null
        | Promise<ReturnType<typeof makeFoodItem> | null>;
      openFoodFactsResult?: ReturnType<typeof makeFoodItem> | null;
      cacheUpsert?: ReturnType<typeof vi.fn>;
      timeoutMs?: number;
      cacheEnabled?: boolean;
    } = {},
  ) => {
    const cacheRepo = {
      findByBarcode: vi.fn(async () => overrides.cacheHit ?? null),
      search: vi.fn(async () => overrides.cacheSearchResults ?? []),
      upsert: overrides.cacheUpsert ?? vi.fn(async () => undefined),
    };

    const localProvider = {
      name: 'local' as const,
      search: vi.fn(async () => overrides.localSearchResults ?? []),
      autocomplete: vi.fn(async () => []),
      getById: vi.fn(async () => null),
      getByBarcode: vi.fn(async () => null),
    };

    const fatsecretProvider = {
      name: 'fatsecret' as const,
      search: vi.fn(async () => overrides.fatsecretSearchResults ?? []),
      autocomplete: vi.fn(async () => []),
      getById: vi.fn(async () => null),
      getByBarcode: vi.fn(async () => overrides.fatsecretResult ?? null),
    };

    const openFoodFactsProvider = {
      name: 'openfoodfacts' as const,
      search: vi.fn(async () => overrides.openFoodFactsSearchResults ?? []),
      autocomplete: vi.fn(async () => []),
      getById: vi.fn(async () => null),
      getByBarcode: vi.fn(async () => overrides.openFoodFactsResult ?? null),
    };

    return {
      service: new FoodService({
        repository: new FoodRepository([localProvider]),
        cacheRepository: cacheRepo as never,
        cacheEnabled: overrides.cacheEnabled ?? false,
        providers: {
          local: localProvider as never,
          fatsecret: fatsecretProvider as never,
          openfoodfacts: openFoodFactsProvider as never,
        },
        primaryTimeoutMs: overrides.timeoutMs ?? 25,
      }),
      cacheRepo,
      localProvider,
      fatsecretProvider,
      openFoodFactsProvider,
    };
  };

  it('returns cache hits before touching providers', async () => {
    const cached = {
      ...makeFoodItem('fatsecret', '123', '0123456789012'),
      source: {
        provider: 'cache' as const,
        sourceId: '0123456789012',
        originalProvider: 'fatsecret' as const,
        originalSourceId: '123',
      } as ReturnType<typeof makeFoodItem>['source'],
    };
    const {
      service,
      cacheRepo,
      fatsecretProvider,
      openFoodFactsProvider,
      localProvider,
    } = createService({
      cacheHit: cached,
      cacheEnabled: true,
    });

    const result = await service.getByBarcode('0123456789012');

    expect(result).toMatchObject({
      source: {
        provider: 'cache',
        originalProvider: 'fatsecret',
        originalSourceId: '123',
      },
      barcode: '0123456789012',
      name: 'fatsecret food',
    });
    expect(cacheRepo.findByBarcode).toHaveBeenCalledWith('0123456789012');
    expect(fatsecretProvider.getByBarcode).not.toHaveBeenCalled();
    expect(openFoodFactsProvider.getByBarcode).not.toHaveBeenCalled();
    expect(localProvider.getByBarcode).not.toHaveBeenCalled();
  });

  it('saves FatSecret UPC-12 results into cache', async () => {
    const fatsecretItem = makeFoodItem('fatsecret', '456', '0123456789012');
    const { service, cacheRepo, fatsecretProvider } = createService({
      fatsecretResult: fatsecretItem,
      cacheEnabled: true,
    });

    const result = await service.getByBarcode('0123456789012');

    expect(result).toMatchObject({
      source: { provider: 'fatsecret' },
      barcode: '0123456789012',
    });
    expect(fatsecretProvider.getByBarcode).toHaveBeenCalledTimes(1);
    expect(cacheRepo.upsert).toHaveBeenCalledWith(fatsecretItem, {
      confidence: 'medium',
    });
  });

  it('falls back from FatSecret timeout to Open Food Facts', async () => {
    const offItem = makeFoodItem('openfoodfacts', 'off-1', '0123456789012');
    const { service, fatsecretProvider, openFoodFactsProvider } = createService(
      {
        fatsecretResult: new Promise<ReturnType<typeof makeFoodItem> | null>(
          () => {},
        ),
        openFoodFactsResult: offItem,
        timeoutMs: 1,
      },
    );

    const result = await service.getByBarcode('0123456789012');

    expect(result).toMatchObject({
      source: { provider: 'openfoodfacts' },
      barcode: '0123456789012',
    });
    expect(fatsecretProvider.getByBarcode).toHaveBeenCalledTimes(1);
    expect(openFoodFactsProvider.getByBarcode).toHaveBeenCalledTimes(1);
  });

  it('routes EAN-13 481 prefixes to Open Food Facts first', async () => {
    const offItem = makeFoodItem('openfoodfacts', 'off-2', '4811234567890');
    const { service, fatsecretProvider, openFoodFactsProvider } = createService(
      {
        openFoodFactsResult: offItem,
      },
    );

    const result = await service.getByBarcode('4811234567890');

    expect(result).toMatchObject({
      source: { provider: 'openfoodfacts' },
      barcode: '4811234567890',
    });
    expect(openFoodFactsProvider.getByBarcode).toHaveBeenCalledTimes(1);
    expect(fatsecretProvider.getByBarcode).not.toHaveBeenCalled();
  });

  it('returns null when all providers miss', async () => {
    const { service } = createService();
    await expect(service.getByBarcode('0123456789012')).resolves.toBeNull();
  });

  it('rejects invalid barcodes', async () => {
    const { service } = createService();
    await expect(service.getByBarcode('abc123')).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_BARCODE',
    });
  });

  it('saves a custom barcode product and serves it from cache on later scans', async () => {
    const { service, cacheRepo } = createService({ cacheEnabled: true });
    const saved = await service.saveCustomBarcodeProduct('4603934000250', {
      name: 'Custom Cola',
      brand: 'Peptonio',
      servingUnit: 'g',
      caloriesPer100g: 42,
      proteinPer100g: 0,
      fatPer100g: 0,
      carbsPer100g: 10.5,
      imageUrl: 'https://example.com/custom-cola.png',
    });

    expect(saved).toMatchObject({
      barcode: '4603934000250',
      name: 'Custom Cola',
      source: { provider: 'custom', sourceId: '4603934000250' },
      servingBase: '100g',
      nutrientsPer100g: {
        calories: 42,
        protein: 0,
        fat: 0,
        carbs: 10.5,
      },
    });
    expect(cacheRepo.upsert).toHaveBeenCalledTimes(1);

    const cached = {
      ...saved,
      source: {
        provider: 'cache' as const,
        sourceId: '4603934000250',
        originalProvider: 'custom' as const,
        originalSourceId: '4603934000250',
      },
    };
    const { service: cacheService } = createService({
      cacheHit: cached as never,
      cacheEnabled: true,
    });
    await expect(
      cacheService.getByBarcode('4603934000250'),
    ).resolves.toMatchObject({
      source: { provider: 'cache', originalProvider: 'custom' },
      name: 'Custom Cola',
    });
  });

  it('includes cache-backed custom products in text search', async () => {
    const customItem = makeFoodItem('custom', 'custom-1', '3210987654321');
    const { service, cacheRepo } = createService({
      cacheSearchResults: [customItem],
      cacheEnabled: true,
    });

    const results = await service.search('CacheFizz');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      source: { provider: 'custom' },
      barcode: '3210987654321',
      name: customItem.name,
    });
    expect(cacheRepo.search).toHaveBeenCalledWith('CacheFizz');
  });

  it('normalizes Open Food Facts per-100g nutrition fields', async () => {
    const provider = new OpenFoodFactsProvider({
      baseUrl: 'https://world.openfoodfacts.org',
      userAgent: 'Peptonio - Backend - Version 1.0.1',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: 1,
            product: {
              code: '1234567890123',
              product_name: 'OFF Pasta',
              brands: 'Brand A, Brand B',
              nutriments: {
                'energy-kcal_100g': 350,
                proteins_100g: 12,
                fat_100g: 2,
                carbohydrates_100g: 68,
              },
              url: 'https://world.openfoodfacts.org/product/1234567890123',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const result = await provider.getByBarcode('1234567890123');

    expect(result).toMatchObject({
      source: { provider: 'openfoodfacts', sourceId: '1234567890123' },
      name: 'OFF Pasta',
      brand: 'Brand A',
      servingBase: '100g',
      nutrientsPer100g: {
        calories: 350,
        protein: 12,
        fat: 2,
        carbs: 68,
      },
      attribution: {
        provider: 'open_food_facts',
        text: 'Food data provided by Open Food Facts',
        url: 'https://world.openfoodfacts.org/product/1234567890123',
      },
    });
  });

  it('routes Cyrillic search queries to Open Food Facts first', async () => {
    const offItem = makeFoodItem('openfoodfacts', 'off-cyr-1', '4603934000250');
    const { service, openFoodFactsProvider, fatsecretProvider } = createService(
      {
        openFoodFactsSearchResults: [offItem],
        fatsecretSearchResults: [
          makeFoodItem('fatsecret', 'fat-1', '9999999999999'),
        ],
        cacheEnabled: true,
      },
    );

    const results = await service.search('гречка');

    expect(results[0]).toMatchObject({
      source: { provider: 'openfoodfacts' },
      name: offItem.name,
    });
    expect(openFoodFactsProvider.search).toHaveBeenCalledTimes(1);
    expect(fatsecretProvider.search).not.toHaveBeenCalled();
  });

  it('falls back from Cyrillic OFF search to FatSecret when OFF is empty', async () => {
    const fatItem = makeFoodItem('fatsecret', 'fat-cyr-1', '9999999999999');
    const { service, openFoodFactsProvider, fatsecretProvider } = createService(
      {
        openFoodFactsSearchResults: [],
        fatsecretSearchResults: [fatItem],
        cacheEnabled: true,
      },
    );

    const results = await service.search('гречка');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      source: { provider: 'fatsecret' },
      name: fatItem.name,
    });
    expect(openFoodFactsProvider.search).toHaveBeenCalledTimes(1);
    expect(fatsecretProvider.search).toHaveBeenCalledTimes(1);
  });

  it('keeps FatSecret primary for Latin search queries', async () => {
    const fatItem = makeFoodItem('fatsecret', 'fat-latin-1', '1111111111111');
    const { service, fatsecretProvider, openFoodFactsProvider } = createService(
      {
        fatsecretSearchResults: [fatItem],
        openFoodFactsSearchResults: [
          makeFoodItem('openfoodfacts', 'off-latin-1', '2222222222222'),
        ],
        cacheEnabled: true,
      },
    );

    const results = await service.search('buckwheat');

    expect(results[0]).toMatchObject({
      source: { provider: 'fatsecret' },
      name: fatItem.name,
    });
    expect(fatsecretProvider.search).toHaveBeenCalledTimes(1);
    expect(openFoodFactsProvider.search).not.toHaveBeenCalled();
  });

  it('falls back from FatSecret search to Open Food Facts when FatSecret is empty', async () => {
    const offItem = makeFoodItem(
      'openfoodfacts',
      'off-latin-fallback',
      '3333333333333',
    );
    const { service, fatsecretProvider, openFoodFactsProvider } = createService(
      {
        fatsecretSearchResults: [],
        openFoodFactsSearchResults: [offItem],
        cacheEnabled: true,
      },
    );

    const results = await service.search('buckwheat');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      source: { provider: 'openfoodfacts' },
      name: offItem.name,
    });
    expect(fatsecretProvider.search).toHaveBeenCalledTimes(1);
    expect(openFoodFactsProvider.search).toHaveBeenCalledTimes(1);
  });

  it('requests Open Food Facts search with encoded Cyrillic query and logs diagnostics', async () => {
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    };
    let requestedUrl = '';
    let requestedUserAgent = '';
    const provider = new OpenFoodFactsProvider({
      baseUrl: 'https://world.openfoodfacts.org',
      userAgent: 'Peptonio - Backend - Version 1.0.1',
      logger,
      fetchImpl: async (input, init) => {
        requestedUrl = String(input);
        requestedUserAgent =
          new Headers(init?.headers as HeadersInit | undefined).get(
            'user-agent',
          ) ?? '';
        return new Response(
          JSON.stringify({
            status: 1,
            products: [
              {
                code: '4603934000250',
                product_name_ru: 'Гречка',
                nutriments: {
                  'energy-kcal_100g': 330,
                  proteins_100g: 12,
                  fat_100g: 3,
                  carbohydrates_100g: 68,
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    });

    const results = await provider.search('гречка');

    expect(results).toHaveLength(1);
    const url = new URL(requestedUrl);
    expect(url.pathname).toBe('/cgi/search.pl');
    expect(url.searchParams.get('search_terms')).toBe('гречка');
    expect(url.searchParams.get('page_size')).toBe('5');
    expect(url.searchParams.get('fields')).toContain('product_name_ru');
    expect(requestedUserAgent).toBe('Peptonio - Backend - Version 1.0.1');
    expect(logger.info).toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.info.mock.calls[0][0]).toMatchObject({
      provider: 'open_food_facts',
      operation: 'text_search',
      queryKind: 'cyrillic',
      result: 'success',
      returnedCount: 1,
      skippedCount: 0,
    });
  });

  it('normalizes Open Food Facts search results with product_name_ru priority', async () => {
    const provider = new OpenFoodFactsProvider({
      baseUrl: 'https://world.openfoodfacts.org',
      userAgent: 'Peptonio - Backend - Version 1.0.1',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: 1,
            products: [
              {
                code: '4603934000250',
                product_name_ru: 'Гречневая крупа',
                product_name: 'Buckwheat groats',
                generic_name: 'Buckwheat',
                brands: 'Русское поле',
                nutriments: {
                  'energy-kcal_100g': 330,
                  proteins_100g: 12,
                  fat_100g: 3,
                  carbohydrates_100g: 68,
                },
                url: 'https://world.openfoodfacts.org/product/4603934000250',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const results = await provider.search('гречка');

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      source: { provider: 'openfoodfacts', sourceId: '4603934000250' },
      name: 'Гречневая крупа',
      brand: 'Русское поле',
      servingBase: '100g',
      nutrientsPer100g: {
        calories: 330,
        protein: 12,
        fat: 3,
        carbs: 68,
      },
    });
  });

  it('retries Open Food Facts search once on transient 503 and returns results', async () => {
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    };
    const fetchImpl = vi.fn(async () => {
      if (fetchImpl.mock.calls.length === 1) {
        return new Response('<html>temporarily unavailable</html>', {
          status: 503,
          headers: { 'Content-Type': 'text/html' },
        });
      }

      return new Response(
        JSON.stringify({
          status: 1,
          products: [
            {
              code: '4603934000250',
              product_name_ru: 'Гречка',
              nutriments: {
                'energy-kcal_100g': 330,
                proteins_100g: 12,
                fat_100g: 3,
                carbohydrates_100g: 68,
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const provider = new OpenFoodFactsProvider({
      baseUrl: 'https://world.openfoodfacts.org',
      userAgent: 'Peptonio - Backend - Version 1.0.1',
      logger,
      fetchImpl: fetchImpl as typeof fetch,
    });

    const results = await provider.search('гречка');

    expect(results).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalled();
    expect(logger.info.mock.calls[0][0]).toMatchObject({
      provider: 'open_food_facts',
      operation: 'text_search',
      result: 'success',
      returnedCount: 1,
    });
  });

  it('skips Open Food Facts search hits without enough nutrition data', async () => {
    const provider = new OpenFoodFactsProvider({
      baseUrl: 'https://world.openfoodfacts.org',
      userAgent: 'Peptonio - Backend - Version 1.0.1',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            status: 1,
            products: [
              {
                code: '4603934000250',
                product_name_ru: 'Плохой продукт',
                nutriments: {
                  proteins_100g: 12,
                  fat_100g: 3,
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    await expect(provider.search('гречка')).resolves.toEqual([]);
  });

  it('logs safe Open Food Facts barcode diagnostics for not-found lookups', async () => {
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    };
    const provider = new OpenFoodFactsProvider({
      baseUrl: 'https://world.openfoodfacts.org',
      userAgent: 'Peptonio - Backend - Version 1.0.1',
      logger,
      fetchImpl: async () => new Response('', { status: 404 }),
    });

    await expect(provider.getByBarcode('4603934000250')).resolves.toBeNull();

    expect(logger.info).toHaveBeenCalled();
    const [payload] = logger.info.mock.calls[0];
    expect(payload).toMatchObject({
      provider: 'open_food_facts',
      operation: 'barcode_lookup',
      barcodeType: 'ean13',
      barcodePrefix: '460',
      result: 'not_found',
      normalizedReason: 'upstream_404',
    });
    expect(JSON.stringify(payload)).not.toContain('secret');
  });

  it('logs safe FatSecret barcode diagnostics for not-found lookups', async () => {
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    };
    const provider = new FatSecretProvider({
      apiBaseUrl: 'https://platform.fatsecret.test/rest/server.api',
      oauthClient: { getAccessToken: async () => 'test-token' },
      logger,
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.includes('/connect/token')) {
          return new Response(
            JSON.stringify({
              access_token: 'test-token',
              expires_in: 3600,
              token_type: 'Bearer',
            }),
            {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            },
          );
        }

        return new Response(
          JSON.stringify({
            error: { code: 211, message: 'No food matches the barcode' },
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      },
    });

    await expect(provider.getByBarcode('4603934000250')).resolves.toBeNull();

    expect(logger.info).toHaveBeenCalled();
    const [payload] = logger.info.mock.calls[0];
    expect(payload).toMatchObject({
      provider: 'fatsecret',
      operation: 'barcode_lookup',
      result: 'not_found',
      normalizedReason: 'upstream_error_211',
    });
    expect(JSON.stringify(payload)).not.toContain('test-token');
  });
});

const createInMemoryFoodCacheDb = () => {
  let storedRow: Record<string, unknown> | null = null;

  return {
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        onConflictDoUpdate: async ({
          set,
        }: {
          set: Record<string, unknown>;
        }) => {
          storedRow = { ...values, ...set };
        },
      }),
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async (limit: number) =>
            limit > 0 && storedRow ? [storedRow] : [],
        }),
      }),
    }),
  } as never;
};

describe('custom barcode product endpoint', () => {
  it('creates a custom EAN-13 barcode product and serves it from cache', async () => {
    const app = createApp({
      config: { ...testConfig, FOOD_CACHE_ENABLED: true },
      db: createInMemoryFoodCacheDb(),
    });

    try {
      const createResponse = await app.inject({
        method: 'POST',
        url: '/foods/barcode/1234567890123/custom',
        payload: {
          name: 'Custom Protein Bar',
          brand: 'Peptonio',
          caloriesPer100g: 250,
          proteinPer100g: 20,
          fatPer100g: 8,
          carbsPer100g: 18,
          imageUrl: 'https://example.com/custom-bar.png',
        },
      });

      const created = createResponse.json() as {
        source: {
          provider: string;
          sourceId: string;
          originalProvider?: string;
        };
        barcode: string;
        name: string;
        brand?: string;
        servingBase: string;
        nutrientsPer100g?: {
          calories: number;
          protein: number;
          fat: number;
          carbs: number;
        };
        attribution?: unknown;
      };

      expect(createResponse.statusCode).toBe(200);
      expect(created).toMatchObject({
        barcode: '1234567890123',
        name: 'Custom Protein Bar',
        brand: 'Peptonio',
        servingBase: '100g',
        source: {
          provider: 'custom',
          sourceId: '1234567890123',
          originalProvider: 'custom',
        },
        nutrientsPer100g: {
          calories: 250,
          protein: 20,
          fat: 8,
          carbs: 18,
        },
      });
      expect(created.attribution).toBeUndefined();

      const cachedResponse = await app.inject({
        method: 'GET',
        url: '/foods/barcode/1234567890123',
      });
      const cached = cachedResponse.json() as {
        source: { provider: string; originalProvider?: string };
        barcode: string;
        name: string;
      };

      expect(cachedResponse.statusCode).toBe(200);
      expect(cached).toMatchObject({
        barcode: '1234567890123',
        name: 'Custom Protein Bar',
        source: { provider: 'cache', originalProvider: 'custom' },
      });
    } finally {
      await app.close();
    }
  });

  it('creates a custom UPC-A barcode product with ml serving base', async () => {
    const app = createApp({
      config: { ...testConfig, FOOD_CACHE_ENABLED: true },
      db: createInMemoryFoodCacheDb(),
    });

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/foods/barcode/123456789012/custom',
        payload: {
          name: 'Custom Juice',
          servingUnit: 'ml',
          caloriesPer100g: 45,
          proteinPer100g: 0,
          fatPer100g: 0,
          carbsPer100g: 11,
        },
      });

      const body = response.json() as {
        barcode: string;
        servingBase: string;
        source: { provider: string; originalProvider?: string };
        nutrientsPer100ml?: {
          calories: number;
          protein: number;
          fat: number;
          carbs: number;
        };
      };

      expect(response.statusCode).toBe(200);
      expect(body).toMatchObject({
        barcode: '123456789012',
        servingBase: '100ml',
        source: { provider: 'custom', originalProvider: 'custom' },
        nutrientsPer100ml: {
          calories: 45,
          protein: 0,
          fat: 0,
          carbs: 11,
        },
      });
    } finally {
      await app.close();
    }
  });

  it('validates barcode and macro payloads', async () => {
    const app = createApp({
      config: { ...testConfig, FOOD_CACHE_ENABLED: true },
    });

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/foods/barcode/not-a-barcode/custom',
        payload: {
          name: 'Custom Product',
          caloriesPer100g: 10,
          proteinPer100g: 1,
          fatPer100g: 1,
          carbsPer100g: 1,
        },
      });

      expect(response.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('rejects empty custom product names', async () => {
    const app = createApp({
      config: { ...testConfig, FOOD_CACHE_ENABLED: true },
    });

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/foods/barcode/4603934000250/custom',
        payload: {
          name: '   ',
          caloriesPer100g: 10,
          proteinPer100g: 1,
          fatPer100g: 1,
          carbsPer100g: 1,
        },
      });

      expect(response.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('rejects invalid macro values', async () => {
    const app = createApp({
      config: { ...testConfig, FOOD_CACHE_ENABLED: true },
    });

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/foods/barcode/4603934000250/custom',
        payload: {
          name: 'Bad Product',
          caloriesPer100g: 1200,
          proteinPer100g: 1,
          fatPer100g: 1,
          carbsPer100g: 1,
        },
      });

      expect(response.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
