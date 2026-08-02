import { AppError } from '../../lib/errors.js';
import {
  detectBarcodeKind,
  foodNutrientsComplete,
} from './food-normalization.js';
import {
  buildFoodItem,
  type NormalizedFoodProduct,
} from './food-normalization.js';
import type {
  FoodItem,
  FoodNutrients,
  FoodProvider,
  FoodProviderName,
} from './types.js';

type ProviderLogger = {
  debug?: (payload: Record<string, unknown>, message?: string) => void;
  info?: (payload: Record<string, unknown>, message?: string) => void;
  warn?: (payload: Record<string, unknown>, message?: string) => void;
};

export type OpenFoodFactsProviderConfig = {
  baseUrl: string;
  userAgent: string;
  fetchImpl?: typeof fetch;
  logger?: ProviderLogger | undefined;
};

type OpenFoodFactsProduct = {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  product_name_ru?: string;
  generic_name?: string;
  brands?: string;
  image_url?: string;
  image_front_url?: string;
  nutriments?: Record<string, unknown>;
  quantity?: string;
  serving_size?: string;
  categories?: string;
  countries?: string;
  url?: string;
  _id?: string;
};

type OpenFoodFactsSearchResponse = {
  count?: number;
  page?: number;
  page_size?: number;
  products?: OpenFoodFactsProduct[];
  status?: number;
  status_verbose?: string;
};

type OpenFoodFactsBarcodeResponse = {
  status?: number;
  status_verbose?: string;
  product?: OpenFoodFactsProduct;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
};

const extractBrand = (brands: string | undefined): string | undefined => {
  if (!brands) {
    return undefined;
  }

  const firstBrand = brands
    .split(',')
    .map((entry) => entry.trim())
    .find(Boolean);

  return firstBrand || undefined;
};

const energyToKcal = (energyKj?: number): number | undefined => {
  if (energyKj === undefined) {
    return undefined;
  }

  return Math.round((energyKj / 4.184) * 10) / 10;
};

const normalizeName = (product: OpenFoodFactsProduct): string | undefined =>
  product.product_name_ru?.trim() ||
  product.product_name?.trim() ||
  product.generic_name?.trim() ||
  product.product_name_en?.trim();

const normalizeOpenFoodFactsProduct = (
  product: OpenFoodFactsProduct,
): NormalizedFoodProduct | null => {
  const nutriments = isRecord(product.nutriments)
    ? product.nutriments
    : undefined;
  const calories =
    toNumber(nutriments?.['energy-kcal_100g']) ??
    energyToKcal(toNumber(nutriments?.energy_100g));
  const protein = toNumber(nutriments?.proteins_100g);
  const fat = toNumber(nutriments?.fat_100g);
  const carbs = toNumber(nutriments?.carbohydrates_100g);

  if (
    calories === undefined ||
    protein === undefined ||
    fat === undefined ||
    carbs === undefined
  ) {
    return null;
  }

  const nutrients: FoodNutrients = {
    calories,
    protein,
    carbs,
    fat,
    ...(toNumber(nutriments?.fiber_100g) === undefined
      ? {}
      : { fiber: toNumber(nutriments?.fiber_100g) ?? 0 }),
    ...(toNumber(nutriments?.sugars_100g) === undefined
      ? {}
      : { sugar: toNumber(nutriments?.sugars_100g) ?? 0 }),
    ...(toNumber(nutriments?.sodium_100g) === undefined
      ? {}
      : { sodium: toNumber(nutriments?.sodium_100g) ?? 0 }),
  };

  if (!foodNutrientsComplete(nutrients)) {
    return null;
  }

  const barcode = product.code?.trim() || product._id?.trim();
  const productName = normalizeName(product);
  if (!barcode || !productName) {
    return null;
  }

  const sourceUrl =
    product.url?.trim() || `https://world.openfoodfacts.org/product/${barcode}`;
  const brand = extractBrand(product.brands);

  return {
    source: {
      provider: 'openfoodfacts',
      sourceId: barcode,
      barcode,
    },
    barcode,
    name: productName,
    ...(brand ? { brand } : {}),
    servingBase: '100g',
    nutrientsPer100g: nutrients,
    servings: [
      { id: '100g', label: '100 g', quantity: 100, unit: 'g', grams: 100 },
    ],
    verified: false,
    attribution: {
      provider: 'open_food_facts',
      text: 'Food data provided by Open Food Facts',
      url: sourceUrl,
    },
    imageUrl: product.image_front_url?.trim() || product.image_url?.trim(),
    rawPayload: {
      product,
    },
    confidence: 'medium',
  };
};

const buildSearchUrl = (baseUrl: string, query: string): string => {
  const url = new URL('/cgi/search.pl', baseUrl.replace(/\/$/, ''));
  url.searchParams.set('search_terms', query);
  url.searchParams.set('search_simple', '1');
  url.searchParams.set('action', 'process');
  url.searchParams.set('json', '1');
  url.searchParams.set('page_size', '5');
  url.searchParams.set(
    'fields',
    [
      'code',
      'product_name',
      'product_name_ru',
      'generic_name',
      'brands',
      'image_url',
      'image_front_url',
      'nutriments',
      'quantity',
      'serving_size',
      'categories',
      'countries',
      'url',
    ].join(','),
  );
  return url.pathname + `?${url.searchParams.toString()}`;
};

const toDiagnosticBase = (barcode: string) => ({
  provider: 'open_food_facts',
  operation: 'barcode_lookup',
  barcodeType: detectBarcodeKind(barcode) ?? 'unknown',
  barcodePrefix: barcode.slice(0, 3),
});

const detectQueryKind = (query: string): 'cyrillic' | 'latin' | 'numeric' => {
  if (/^\d+$/.test(query)) {
    return 'numeric';
  }

  if (/[А-Яа-яЁё]/.test(query)) {
    return 'cyrillic';
  }

  return 'latin';
};

const toSearchDiagnosticBase = (query: string) => ({
  provider: 'open_food_facts',
  operation: 'text_search',
  queryKind: detectQueryKind(query),
  queryLength: query.length,
});

export class OpenFoodFactsProvider implements FoodProvider {
  readonly name: FoodProviderName = 'openfoodfacts';
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: OpenFoodFactsProviderConfig) {
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private log(
    level: 'debug' | 'info' | 'warn',
    payload: Record<string, unknown>,
    message: string,
  ): void {
    this.config.logger?.[level]?.(payload, message);
  }

  private async requestJson(
    path: string,
  ): Promise<{ status: number; payload: unknown | null }> {
    let response: Response;
    try {
      response = await this.fetchImpl(
        `${this.config.baseUrl.replace(/\/$/, '')}${path}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': this.config.userAgent,
          },
        },
      );
    } catch (error) {
      throw new AppError(
        502,
        'OPENFOODFACTS_REQUEST_FAILED',
        'Food provider request failed',
        {
          cause: error instanceof Error ? error.name : 'unknown',
        },
      );
    }

    if (response.status === 429) {
      throw new AppError(
        429,
        'OPENFOODFACTS_RATE_LIMITED',
        'Food provider rate limited',
        {
          statusCode: response.status,
        },
      );
    }

    if (response.status === 404) {
      return { status: response.status, payload: null };
    }

    if (!response.ok) {
      throw new AppError(
        502,
        'OPENFOODFACTS_REQUEST_FAILED',
        'Food provider request failed',
        {
          statusCode: response.status,
        },
      );
    }

    return {
      status: response.status,
      payload: await response.json().catch(() => null),
    };
  }

  async search(query: string): Promise<FoodItem[]> {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      return [];
    }

    const startedAt = Date.now();
    const diagnostics = toSearchDiagnosticBase(trimmedQuery);
    const maxAttempts = 3;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const { status, payload } = await this.requestJson(
          buildSearchUrl(this.config.baseUrl, trimmedQuery),
        );
        const response = payload as OpenFoodFactsSearchResponse | null;
        const products = Array.isArray(response?.products)
          ? response.products
          : [];
        const normalized = products
          .map((product) => normalizeOpenFoodFactsProduct(product))
          .filter((product): product is NormalizedFoodProduct =>
            Boolean(product),
          )
          .map((product) => buildFoodItem(product));
        const skippedCount = Math.max(0, products.length - normalized.length);
        const result = normalized.length > 0 ? 'success' : 'empty';
        const normalizedReason =
          normalized.length > 0
            ? 'normalized'
            : products.length > 0
              ? 'missing_nutrients'
              : 'no_products';

        this.log(
          'info',
          {
            ...diagnostics,
            upstreamStatusCode: status,
            durationMs: Date.now() - startedAt,
            attemptCount: attempt,
            result,
            returnedCount: normalized.length,
            skippedCount,
            normalizedReason,
          },
          'Open Food Facts text search',
        );

        return normalized;
      } catch (error) {
        lastError = error;
        const retryable =
          error instanceof AppError &&
          error.code === 'OPENFOODFACTS_REQUEST_FAILED' &&
          (error.statusCode === 502 ||
            error.statusCode === 503 ||
            error.statusCode === 429 ||
            error.statusCode === undefined);
        const rateLimited =
          error instanceof AppError &&
          error.code === 'OPENFOODFACTS_RATE_LIMITED';

        if (attempt < maxAttempts && (retryable || rateLimited)) {
          await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
          continue;
        }

        const durationMs = Date.now() - startedAt;
        const result = rateLimited ? 'rate_limited' : 'error';
        const normalizedReason = rateLimited
          ? 'rate_limited'
          : error instanceof AppError
            ? error.code === 'OPENFOODFACTS_REQUEST_FAILED' &&
              (error.statusCode === 502 || error.statusCode === 503)
              ? `upstream_${error.statusCode}`
              : error.code
            : 'request_failed';

        this.log(
          'warn',
          {
            ...diagnostics,
            durationMs,
            attemptCount: attempt,
            result,
            returnedCount: 0,
            skippedCount: 0,
            normalizedReason,
            upstreamStatusCode:
              error instanceof AppError ? error.statusCode : undefined,
          },
          'Open Food Facts text search',
        );
        throw error;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new AppError(
          502,
          'OPENFOODFACTS_REQUEST_FAILED',
          'Food provider request failed',
        );
  }

  async autocomplete(query: string): Promise<string[]> {
    void query;
    return [];
  }

  async getById(id: string): Promise<FoodItem | null> {
    void id;
    return null;
  }

  async getByBarcode(barcode: string): Promise<FoodItem | null> {
    const startedAt = Date.now();
    const diagnosticBase = toDiagnosticBase(barcode);

    try {
      const { status, payload } = await this.requestJson(
        `/api/v2/product/${encodeURIComponent(barcode)}.json`,
      );
      const response = payload as OpenFoodFactsBarcodeResponse | null;

      if (status === 404) {
        this.log(
          'info',
          {
            ...diagnosticBase,
            upstreamStatusCode: status,
            durationMs: Date.now() - startedAt,
            result: 'not_found',
            normalizedReason: 'upstream_404',
          },
          'Open Food Facts barcode lookup',
        );
        return null;
      }

      if (!response || response.status === 0 || !response.product) {
        this.log(
          'info',
          {
            ...diagnosticBase,
            upstreamStatusCode: status,
            durationMs: Date.now() - startedAt,
            result: 'not_found',
            normalizedReason: !response
              ? 'empty_payload'
              : response.status === 0
                ? 'status_0'
                : 'missing_product',
          },
          'Open Food Facts barcode lookup',
        );
        return null;
      }

      const normalized = normalizeOpenFoodFactsProduct(response.product);
      if (!normalized) {
        this.log(
          'info',
          {
            ...diagnosticBase,
            upstreamStatusCode: status,
            durationMs: Date.now() - startedAt,
            result: 'not_found',
            normalizedReason: 'missing_nutrients',
          },
          'Open Food Facts barcode lookup',
        );
        return null;
      }

      this.log(
        'info',
        {
          ...diagnosticBase,
          upstreamStatusCode: status,
          durationMs: Date.now() - startedAt,
          result: 'success',
          normalizedReason: 'normalized',
        },
        'Open Food Facts barcode lookup',
      );

      return buildFoodItem(normalized);
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      const result =
        error instanceof AppError && error.code === 'OPENFOODFACTS_RATE_LIMITED'
          ? 'rate_limited'
          : 'error';
      const normalizedReason =
        error instanceof AppError && error.code === 'OPENFOODFACTS_RATE_LIMITED'
          ? 'rate_limited'
          : error instanceof AppError
            ? error.code
            : 'request_failed';
      this.log(
        'warn',
        {
          ...diagnosticBase,
          durationMs,
          result,
          normalizedReason,
          upstreamStatusCode:
            error instanceof AppError ? error.statusCode : undefined,
        },
        'Open Food Facts barcode lookup',
      );
      throw error;
    }
  }
}

export const createOpenFoodFactsProvider = (config: {
  OPEN_FOOD_FACTS_BASE_URL?: string | undefined;
  OPEN_FOOD_FACTS_USER_AGENT?: string | undefined;
  logger?: ProviderLogger | undefined;
}): OpenFoodFactsProvider | null => {
  const baseUrl =
    config.OPEN_FOOD_FACTS_BASE_URL?.trim() ||
    'https://world.openfoodfacts.org';
  const userAgent = config.OPEN_FOOD_FACTS_USER_AGENT?.trim();

  if (!baseUrl || !userAgent) {
    return null;
  }

  return new OpenFoodFactsProvider({
    baseUrl,
    userAgent,
    logger: config.logger,
  });
};
