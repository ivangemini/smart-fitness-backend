import { AppError } from '../../lib/errors.js';
import type { Database } from '../../db/client.js';
import { FoodRepository } from './food-repository.js';
import { FoodCacheRepository } from './food-cache-repository.js';
import { isSupportedBarcode, normalizeBarcode, pickBarcodeSearchOrder } from './food-normalization.js';
import { createFatSecretProvider, type FatSecretProvider } from './fatsecret-provider.js';
import { LocalFoodProvider } from './local-food-provider.js';
import { createOpenFoodFactsProvider, type OpenFoodFactsProvider } from './openfoodfacts-provider.js';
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
  providers: Partial<Record<FoodProviderName, FoodProvider>>;
  primaryTimeoutMs: number;
  logger?: FoodServiceLogger | undefined;
};

const isAppError = (error: unknown): error is AppError => error instanceof AppError;

const timeoutAfter = (timeoutMs: number): Promise<never> =>
  new Promise((_, reject) => {
    setTimeout(() => {
      reject(new AppError(504, 'FOOD_PROVIDER_TIMEOUT', 'Food provider timed out', { timeoutMs }));
    }, timeoutMs);
  });

export class FoodService {
  constructor(private readonly deps: FoodServiceDependencies) {}

  async search(query: string): Promise<FoodItem[]> {
    return this.deps.repository.search(query);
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

    const cacheHit = await this.deps.cacheRepository?.findByBarcode(barcode);
    if (cacheHit) {
      this.deps.logger?.debug?.({ barcode, source: 'cache' }, 'Food cache hit');
      return cacheHit;
    }

    const order = pickBarcodeSearchOrder(barcode);
    const attempts: Array<{ provider: FoodProviderName; status: string; durationMs: number; errorCode?: string }> = [];

    for (const providerName of order) {
      const provider = this.deps.providers[providerName];
      if (!provider) {
        continue;
      }

      const startedAt = Date.now();
      try {
        const result = (await Promise.race([provider.getByBarcode(barcode), timeoutAfter(this.deps.primaryTimeoutMs)])) as FoodItem | null;
        const durationMs = Date.now() - startedAt;

        if (!result) {
          attempts.push({ provider: providerName, status: 'not_found', durationMs });
          this.deps.logger?.debug?.({ barcode, provider: providerName, status: 'not_found', durationMs }, 'Food barcode lookup attempt');
          continue;
        }

        attempts.push({ provider: providerName, status: 'success', durationMs });
        this.deps.logger?.debug?.({ barcode, provider: providerName, status: 'success', durationMs }, 'Food barcode lookup attempt');

        if (providerName !== 'local' && this.deps.cacheRepository) {
          await this.deps.cacheRepository.upsert(result, {
            confidence: result.verified ? 'high' : 'medium',
          }).catch((error) => {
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
        attempts.push({ provider: providerName, status: 'error', durationMs, errorCode });
        this.deps.logger?.debug?.({ barcode, provider: providerName, status: 'error', durationMs, errorCode }, 'Food barcode lookup attempt');

        if (providerName === 'local') {
          continue;
        }

        if (isAppError(error) && error.statusCode === 400) {
          continue;
        }
      }
    }

    this.deps.logger?.info?.({ barcode, attempts }, 'Food barcode lookup exhausted');
    return null;
  }
}

export const createFoodService = (config: FoodServiceConfig, db: Database, logger?: FoodServiceLogger): FoodService => {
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
        })
      : null;

  const openFoodFactsProvider: OpenFoodFactsProvider | null =
    config.OPEN_FOOD_FACTS_BASE_URL && config.OPEN_FOOD_FACTS_USER_AGENT
      ? createOpenFoodFactsProvider({
          OPEN_FOOD_FACTS_BASE_URL: config.OPEN_FOOD_FACTS_BASE_URL,
          OPEN_FOOD_FACTS_USER_AGENT: config.OPEN_FOOD_FACTS_USER_AGENT,
        })
      : null;

  const searchRepository = new FoodRepository([localProvider, ...(fatSecretProvider ? [fatSecretProvider] : [])]);
  const cacheRepository = config.FOOD_CACHE_ENABLED ? new FoodCacheRepository({ enabled: true, db }) : undefined;

  const dependencies: FoodServiceDependencies = {
    repository: searchRepository,
    providers: {
      local: localProvider,
      ...(fatSecretProvider ? { fatsecret: fatSecretProvider } : {}),
      ...(openFoodFactsProvider ? { openfoodfacts: openFoodFactsProvider } : {}),
    },
    primaryTimeoutMs: config.FOOD_PROVIDER_PRIMARY_TIMEOUT_MS,
    logger,
    ...(cacheRepository ? { cacheRepository } : {}),
  };

  return new FoodService(dependencies);
};
