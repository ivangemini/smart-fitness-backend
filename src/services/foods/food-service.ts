import { AppError } from '../../lib/errors.js';
import type { Database } from '../../db/client.js';
import { FoodRepository } from './food-repository.js';
import { FoodCacheRepository } from './food-cache-repository.js';
import {
  buildFoodItem,
  isSupportedBarcode,
  normalizeBarcode,
  pickBarcodeSearchOrder,
} from './food-normalization.js';
import {
  createFatSecretProvider,
  type FatSecretProvider,
} from './fatsecret-provider.js';
import { LocalFoodProvider } from './local-food-provider.js';
import {
  createOpenFoodFactsProvider,
  type OpenFoodFactsProvider,
} from './openfoodfacts-provider.js';
import type { FoodItem, FoodProvider, FoodProviderName } from './types.js';

export type FoodServiceConfig = {
  FOOD_PROVIDER_PRIMARY_TIMEOUT_MS: number;
  FOOD_CACHE_ENABLED: boolean;
  OPEN_FOOD_FACTS_BASE_URL?: string | undefined;
  OPEN_FOOD_FACTS_USER_AGENT?: string | undefined;
  FATSECRET_CLIENT_ID?: string | undefined;
  FATSECRET_CLIENT_SECRET?: string | undefined;
  FATSECRET_SCOPE?: string | undefined;
  FATSECRET_TOKEN_URL?: string | undefined;
  FATSECRET_API_BASE_URL?: string | undefined;
};

export type FoodServiceLogger = {
  debug?: (payload: Record<string, unknown>, message?: string) => void;
  info?: (payload: Record<string, unknown>, message?: string) => void;
  warn?: (payload: Record<string, unknown>, message?: string) => void;
};

export type FoodServiceDependencies = {
  repository: FoodRepository;
  cacheRepository?: FoodCacheRepository | undefined;
  cacheEnabled: boolean;
  providers: Partial<Record<FoodProviderName, FoodProvider>>;
  primaryTimeoutMs: number;
  logger?: FoodServiceLogger | undefined;
};

export type CustomBarcodeProductInput = {
  name: string;
  brand?: string | undefined;
  servingUnit?: 'g' | 'ml';
  caloriesPer100g: number;
  proteinPer100g: number;
  fatPer100g: number;
  carbsPer100g: number;
  imageUrl?: string | undefined;
};

const isAppError = (error: unknown): error is AppError =>
  error instanceof AppError;

const timeoutAfter = (timeoutMs: number): Promise<never> =>
  new Promise((_, reject) => {
    setTimeout(() => {
      reject(
        new AppError(504, 'FOOD_PROVIDER_TIMEOUT', 'Food provider timed out', {
          timeoutMs,
        }),
      );
    }, timeoutMs);
  });

const containsCyrillic = (value: string): boolean => /[А-Яа-яЁё]/.test(value);

const isLikelyBarcodeQuery = (value: string): boolean =>
  /^\d{12,13}$/.test(value);

const normalizeSearchKey = (value: string): string =>
  value.toLowerCase().replace(/\s+/g, ' ').trim();

const dedupeFoodItems = (items: FoodItem[]): FoodItem[] => {
  const seen = new Set<string>();
  const result: FoodItem[] = [];

  for (const item of items) {
    const keys = [
      item.barcode ? `barcode:${item.barcode}` : null,
      `source:${item.source.provider}:${item.source.sourceId}`,
      `namebrand:${normalizeSearchKey(item.name)}|${normalizeSearchKey(item.brand ?? '')}`,
    ].filter((key): key is string => Boolean(key));

    if (keys.some((key) => seen.has(key))) {
      continue;
    }

    for (const key of keys) {
      seen.add(key);
    }

    result.push(item);
  }

  return result;
};

export class FoodService {
  constructor(private readonly deps: FoodServiceDependencies) {}

  async search(rawQuery: string): Promise<FoodItem[]> {
    const query = rawQuery.trim();
    if (!query) {
      return [];
    }

    if (isLikelyBarcodeQuery(query)) {
      const food = await this.getByBarcode(query);
      return food ? [food] : [];
    }

    const cacheResults =
      this.deps.cacheEnabled && this.deps.cacheRepository
        ? await this.deps.cacheRepository.search(query).catch(() => [])
        : [];
    const localProvider = this.deps.providers.local;
    const localResults = localProvider
      ? await localProvider.search(query).catch(() => [])
      : [];
    const seededResults = dedupeFoodItems([...cacheResults, ...localResults]);

    const isCyrillic = containsCyrillic(query);
    const primaryProviderName: FoodProviderName = isCyrillic
      ? 'openfoodfacts'
      : 'fatsecret';
    const secondaryProviderName: FoodProviderName = isCyrillic
      ? 'fatsecret'
      : 'openfoodfacts';

    const primaryProvider = this.deps.providers[primaryProviderName];
    const primaryResults = primaryProvider
      ? await primaryProvider.search(query).catch(() => [])
      : [];
    if (primaryResults.length > 0) {
      return dedupeFoodItems([...seededResults, ...primaryResults]);
    }

    const secondaryProvider = this.deps.providers[secondaryProviderName];
    const secondaryResults = secondaryProvider
      ? await secondaryProvider.search(query).catch(() => [])
      : [];
    return dedupeFoodItems([
      ...seededResults,
      ...primaryResults,
      ...secondaryResults,
    ]);
  }

  async autocomplete(query: string): Promise<string[]> {
    return this.deps.repository.autocomplete(query);
  }

  async getById(id: string): Promise<FoodItem | null> {
    return this.deps.repository.getById(id);
  }

  async getByBarcode(rawBarcode: string): Promise<FoodItem | null> {
    const barcode = normalizeBarcode(rawBarcode);
    if (!isSupportedBarcode(barcode)) {
      throw new AppError(400, 'INVALID_BARCODE', 'Unsupported barcode format');
    }

    const cacheHit =
      this.deps.cacheEnabled &&
      this.deps.cacheRepository &&
      (await this.deps.cacheRepository.findByBarcode(barcode));
    if (cacheHit) {
      this.deps.logger?.debug?.({ barcode, source: 'cache' }, 'Food cache hit');
      return cacheHit;
    }

    const order = pickBarcodeSearchOrder(barcode);
    const attempts: Array<{
      provider: FoodProviderName;
      status: string;
      durationMs: number;
      errorCode?: string;
    }> = [];

    for (const providerName of order) {
      const provider = this.deps.providers[providerName];
      if (!provider) {
        continue;
      }

      const startedAt = Date.now();
      try {
        const result = (await Promise.race([
          provider.getByBarcode(barcode),
          timeoutAfter(this.deps.primaryTimeoutMs),
        ])) as FoodItem | null;
        const durationMs = Date.now() - startedAt;

        if (!result) {
          attempts.push({
            provider: providerName,
            status: 'not_found',
            durationMs,
          });
          this.deps.logger?.debug?.(
            {
              barcode,
              provider: providerName,
              status: 'not_found',
              durationMs,
            },
            'Food barcode lookup attempt',
          );
          continue;
        }

        attempts.push({
          provider: providerName,
          status: 'success',
          durationMs,
        });
        this.deps.logger?.debug?.(
          { barcode, provider: providerName, status: 'success', durationMs },
          'Food barcode lookup attempt',
        );

        if (
          this.deps.cacheEnabled &&
          providerName !== 'local' &&
          this.deps.cacheRepository
        ) {
          await this.deps.cacheRepository
            .upsert(result, {
              confidence: result.verified ? 'high' : 'medium',
            })
            .catch((error) => {
              this.deps.logger?.warn?.(
                {
                  barcode,
                  provider: providerName,
                  status: 'cache_write_failed',
                  errorCode: isAppError(error) ? error.code : 'UNKNOWN_ERROR',
                },
                'Food cache write failed',
              );
            });
        }

        return result;
      } catch (error) {
        const durationMs = Date.now() - startedAt;
        const errorCode = isAppError(error) ? error.code : 'UNKNOWN_ERROR';
        attempts.push({
          provider: providerName,
          status: 'error',
          durationMs,
          errorCode,
        });
        this.deps.logger?.debug?.(
          {
            barcode,
            provider: providerName,
            status: 'error',
            durationMs,
            errorCode,
          },
          'Food barcode lookup attempt',
        );

        if (providerName === 'local') {
          continue;
        }

        if (isAppError(error) && error.statusCode === 400) {
          continue;
        }
      }
    }

    this.deps.logger?.info?.(
      { barcode, attempts },
      'Food barcode lookup exhausted',
    );
    return null;
  }

  async saveCustomBarcodeProduct(
    rawBarcode: string,
    input: CustomBarcodeProductInput,
  ): Promise<FoodItem> {
    const barcode = normalizeBarcode(rawBarcode);
    if (!isSupportedBarcode(barcode)) {
      throw new AppError(400, 'INVALID_BARCODE', 'Unsupported barcode format');
    }

    const cacheRepository = this.deps.cacheRepository;
    if (!cacheRepository) {
      throw new AppError(
        503,
        'FOOD_CACHE_UNAVAILABLE',
        'Food cache unavailable',
      );
    }

    const name = input.name.trim();
    const brand = input.brand?.trim();
    const servingUnit = input.servingUnit ?? 'g';
    const servingBase = servingUnit === 'ml' ? '100ml' : '100g';
    const nutrients = {
      calories: input.caloriesPer100g,
      protein: input.proteinPer100g,
      carbs: input.carbsPer100g,
      fat: input.fatPer100g,
    };

    const food =
      servingBase === '100ml'
        ? buildFoodItem({
            source: {
              provider: 'custom',
              sourceId: barcode,
              barcode,
            },
            barcode,
            name,
            ...(brand ? { brand } : {}),
            servingBase,
            nutrientsPer100ml: nutrients,
            servings: [
              {
                id: '100ml',
                label: '100 ml',
                quantity: 100,
                unit: 'ml',
                milliliters: 100,
              },
            ],
            verified: true,
            confidence: 'high',
          })
        : buildFoodItem({
            source: {
              provider: 'custom',
              sourceId: barcode,
              barcode,
            },
            barcode,
            name,
            ...(brand ? { brand } : {}),
            servingBase,
            nutrientsPer100g: nutrients,
            servings: [
              {
                id: '100g',
                label: '100 g',
                quantity: 100,
                unit: 'g',
                grams: 100,
              },
            ],
            verified: true,
            confidence: 'high',
          });

    const customFood = {
      ...food,
      source: {
        ...food.source,
        originalProvider: 'custom' as const,
      },
    } as FoodItem;

    await cacheRepository.upsert(customFood, {
      confidence: 'high',
      rawPayload: {
        kind: 'custom-barcode-product',
        barcode,
        name,
        ...(brand ? { brand } : {}),
        servingUnit,
        caloriesPer100g: input.caloriesPer100g,
        proteinPer100g: input.proteinPer100g,
        fatPer100g: input.fatPer100g,
        carbsPer100g: input.carbsPer100g,
        ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
      },
      ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
    });

    return customFood;
  }
}

export const createFoodService = (
  config: FoodServiceConfig,
  db: Database,
  logger?: FoodServiceLogger,
): FoodService => {
  const localProvider = new LocalFoodProvider();
  const fatSecretProvider: FatSecretProvider | null =
    config.FATSECRET_CLIENT_ID &&
    config.FATSECRET_CLIENT_SECRET &&
    config.FATSECRET_SCOPE &&
    config.FATSECRET_TOKEN_URL &&
    config.FATSECRET_API_BASE_URL
      ? createFatSecretProvider({
          FATSECRET_CLIENT_ID: config.FATSECRET_CLIENT_ID,
          FATSECRET_CLIENT_SECRET: config.FATSECRET_CLIENT_SECRET,
          FATSECRET_SCOPE: config.FATSECRET_SCOPE,
          FATSECRET_TOKEN_URL: config.FATSECRET_TOKEN_URL,
          FATSECRET_API_BASE_URL: config.FATSECRET_API_BASE_URL,
          logger,
        })
      : null;

  const openFoodFactsProvider: OpenFoodFactsProvider | null =
    config.OPEN_FOOD_FACTS_BASE_URL && config.OPEN_FOOD_FACTS_USER_AGENT
      ? createOpenFoodFactsProvider({
          OPEN_FOOD_FACTS_BASE_URL: config.OPEN_FOOD_FACTS_BASE_URL,
          OPEN_FOOD_FACTS_USER_AGENT: config.OPEN_FOOD_FACTS_USER_AGENT,
          logger,
        })
      : null;

  const searchRepository = new FoodRepository([
    localProvider,
    ...(fatSecretProvider ? [fatSecretProvider] : []),
  ]);
  const cacheRepository = new FoodCacheRepository({ enabled: true, db });

  const dependencies: FoodServiceDependencies = {
    repository: searchRepository,
    cacheEnabled: config.FOOD_CACHE_ENABLED,
    providers: {
      local: localProvider,
      ...(fatSecretProvider ? { fatsecret: fatSecretProvider } : {}),
      ...(openFoodFactsProvider
        ? { openfoodfacts: openFoodFactsProvider }
        : {}),
    },
    primaryTimeoutMs: config.FOOD_PROVIDER_PRIMARY_TIMEOUT_MS,
    logger,
    cacheRepository,
  };

  return new FoodService(dependencies);
};
