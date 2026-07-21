import { AppError } from '../../lib/errors.js';
import type { FoodItem, FoodNutrients, FoodProvider, FoodProviderName } from './types.js';
import { buildFoodItem, foodNutrientsComplete, type NormalizedFoodProduct } from './food-normalization.js';

export type OpenFoodFactsProviderConfig = {
  baseUrl: string;
  userAgent: string;
  fetchImpl?: typeof fetch;
};

type OpenFoodFactsProduct = {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  generic_name?: string;
  brands?: string;
  image_url?: string;
  image_front_url?: string;
  nutriments?: Record<string, unknown>;
  url?: string;
  _id?: string;
};

type OpenFoodFactsResponse = {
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

const normalizeOpenFoodFactsProduct = (product: OpenFoodFactsProduct): NormalizedFoodProduct | null => {
  const nutriments = isRecord(product.nutriments) ? product.nutriments : undefined;
  const calories = toNumber(nutriments?.['energy-kcal_100g']) ?? energyToKcal(toNumber(nutriments?.energy_100g));
  const protein = toNumber(nutriments?.proteins_100g);
  const fat = toNumber(nutriments?.fat_100g);
  const carbs = toNumber(nutriments?.carbohydrates_100g);

  if (calories === undefined || protein === undefined || fat === undefined || carbs === undefined) {
    return null;
  }

  const nutrients: FoodNutrients = {
    calories,
    protein,
    carbs,
    fat,
    ...(toNumber(nutriments?.fiber_100g) === undefined ? {} : { fiber: toNumber(nutriments?.fiber_100g) ?? 0 }),
    ...(toNumber(nutriments?.sugars_100g) === undefined ? {} : { sugar: toNumber(nutriments?.sugars_100g) ?? 0 }),
    ...(toNumber(nutriments?.sodium_100g) === undefined ? {} : { sodium: toNumber(nutriments?.sodium_100g) ?? 0 }),
  };

  if (!foodNutrientsComplete(nutrients)) {
    return null;
  }

  const barcode = product.code?.trim();
  const productName = product.product_name?.trim() || product.product_name_en?.trim() || product.generic_name?.trim();
  if (!barcode || !productName) {
    return null;
  }

  const sourceUrl = product.url?.trim() || `https://world.openfoodfacts.org/product/${barcode}`;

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
    servings: [{ id: '100g', label: '100 g', quantity: 100, unit: 'g', grams: 100 }],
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

export class OpenFoodFactsProvider implements FoodProvider {
  readonly name: FoodProviderName = 'openfoodfacts';
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: OpenFoodFactsProviderConfig) {
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private async requestJson(path: string): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.config.baseUrl.replace(/\/$/, '')}${path}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': this.config.userAgent,
        },
      });
    } catch (error) {
      throw new AppError(502, 'OPENFOODFACTS_REQUEST_FAILED', 'Food provider request failed', {
        cause: error instanceof Error ? error.name : 'unknown',
      });
    }

    if (response.status === 429) {
      throw new AppError(429, 'OPENFOODFACTS_RATE_LIMITED', 'Food provider rate limited', {
        statusCode: response.status,
      });
    }

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new AppError(502, 'OPENFOODFACTS_REQUEST_FAILED', 'Food provider request failed', {
        statusCode: response.status,
      });
    }

    return response.json().catch(() => null);
  }

  async search(query: string): Promise<FoodItem[]> {
    void query;
    return [];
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
    const payload = (await this.requestJson(`/api/v2/product/${encodeURIComponent(barcode)}.json`)) as OpenFoodFactsResponse | null;
    if (!payload || payload.status === 0 || !payload.product) {
      return null;
    }

    const normalized = normalizeOpenFoodFactsProduct(payload.product);
    return normalized ? buildFoodItem(normalized) : null;
  }
}

export const createOpenFoodFactsProvider = (config: {
  OPEN_FOOD_FACTS_BASE_URL?: string | undefined;
  OPEN_FOOD_FACTS_USER_AGENT?: string | undefined;
}): OpenFoodFactsProvider | null => {
  const baseUrl = config.OPEN_FOOD_FACTS_BASE_URL?.trim() || 'https://world.openfoodfacts.org';
  const userAgent = config.OPEN_FOOD_FACTS_USER_AGENT?.trim();

  if (!baseUrl || !userAgent) {
    return null;
  }

  return new OpenFoodFactsProvider({ baseUrl, userAgent });
};
