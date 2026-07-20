import type { FoodItem, FoodNutrients, FoodProvider, FoodProviderName } from './types.js';

export type FatSecretProviderConfig = {
  clientId: string;
  clientSecret: string;
  apiBaseUrl: string;
};

type FatSecretFoodResponse = {
  food_id?: string | number;
  food_name?: string;
  brand_name?: string;
  food_url?: string;
  barcode?: string;
  servings?: {
    serving?: FatSecretServingResponse | FatSecretServingResponse[];
  };
};

type FatSecretServingResponse = {
  serving_id?: string | number;
  serving_description?: string;
  metric_serving_amount?: string | number;
  metric_serving_unit?: string;
  calories?: string | number;
  protein?: string | number;
  carbohydrate?: string | number;
  fat?: string | number;
  fiber?: string | number;
  sugar?: string | number;
  sodium?: string | number;
};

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

const firstServing = (food: FatSecretFoodResponse): FatSecretServingResponse | undefined => {
  const serving = food.servings?.serving;
  if (Array.isArray(serving)) {
    return serving[0];
  }

  return serving;
};

const scaleToBase = (serving: FatSecretServingResponse, multiplier: number): FoodNutrients => ({
  calories: Math.round((toNumber(serving.calories) ?? 0) * multiplier * 10) / 10,
  protein: Math.round((toNumber(serving.protein) ?? 0) * multiplier * 10) / 10,
  carbs: Math.round((toNumber(serving.carbohydrate) ?? 0) * multiplier * 10) / 10,
  fat: Math.round((toNumber(serving.fat) ?? 0) * multiplier * 10) / 10,
  ...(toNumber(serving.fiber) === undefined ? {} : { fiber: Math.round((toNumber(serving.fiber) ?? 0) * multiplier * 10) / 10 }),
  ...(toNumber(serving.sugar) === undefined ? {} : { sugar: Math.round((toNumber(serving.sugar) ?? 0) * multiplier * 10) / 10 }),
  ...(toNumber(serving.sodium) === undefined ? {} : { sodium: Math.round((toNumber(serving.sodium) ?? 0) * multiplier * 10) / 10 }),
});

export class FatSecretProvider implements FoodProvider {
  readonly name: FoodProviderName = 'fatsecret';

  constructor(private readonly config: FatSecretProviderConfig) {}

  async search(): Promise<FoodItem[]> {
    // TODO: Implement OAuth/token retrieval in an isolated client with token caching and tests.
    // TODO: Respect FatSecret rate limits, caching limits, and Basic vs Premier feature differences.
    return [];
  }

  async getByBarcode(): Promise<FoodItem | null> {
    // TODO: Wire barcode lookup only after the FatSecret feature tier and response contract are confirmed.
    return null;
  }

  async getById(): Promise<FoodItem | null> {
    // TODO: Wire food detail lookup through the isolated FatSecret client without exposing credentials.
    return null;
  }

  mapFoodResponse(food: FatSecretFoodResponse): FoodItem {
    const sourceId = String(food.food_id ?? '');
    const serving = firstServing(food);
    const metricAmount = serving ? toNumber(serving.metric_serving_amount) : undefined;
    const metricUnit = serving?.metric_serving_unit?.toLowerCase();
    const servingBase = metricUnit === 'ml' ? '100ml' : '100g';
    const multiplier = metricAmount && metricAmount > 0 ? 100 / metricAmount : 1;
    const nutrients = serving ? scaleToBase(serving, multiplier) : { calories: 0, protein: 0, carbs: 0, fat: 0 };

    return {
      id: `fatsecret:${sourceId}`,
      source: {
        provider: 'fatsecret',
        sourceId,
      },
      ...(food.barcode ? { barcode: food.barcode } : {}),
      name: food.food_name ?? 'Unknown food',
      ...(food.brand_name ? { brand: food.brand_name } : {}),
      servingBase,
      ...(servingBase === '100ml' ? { nutrientsPer100ml: nutrients } : { nutrientsPer100g: nutrients }),
      servings: serving
        ? [
            {
              id: String(serving.serving_id ?? `${sourceId}:serving`),
              label: serving.serving_description ?? (servingBase === '100ml' ? '100 ml' : '100 g'),
              quantity: metricAmount ?? 100,
              unit: metricUnit === 'ml' ? 'ml' : 'g',
              ...(metricUnit === 'ml' ? { milliliters: metricAmount ?? 100 } : { grams: metricAmount ?? 100 }),
            },
          ]
        : [],
      verified: false,
      attribution: {
        provider: 'fatsecret',
        text: 'Food data provided by FatSecret. Attribution required where displayed.',
        ...(food.food_url ? { url: food.food_url } : {}),
      },
    };
  }

  isConfigured(): boolean {
    return Boolean(this.config.clientId && this.config.clientSecret && this.config.apiBaseUrl);
  }
}

export const createFatSecretProvider = (config: {
  FATSECRET_CLIENT_ID?: string | undefined;
  FATSECRET_CLIENT_SECRET?: string | undefined;
  FATSECRET_API_BASE_URL?: string | undefined;
}): FatSecretProvider | null => {
  const clientId = config.FATSECRET_CLIENT_ID?.trim();
  const clientSecret = config.FATSECRET_CLIENT_SECRET?.trim();
  const apiBaseUrl = config.FATSECRET_API_BASE_URL?.trim();

  if (!clientId || !clientSecret || !apiBaseUrl) {
    return null;
  }

  return new FatSecretProvider({ clientId, clientSecret, apiBaseUrl });
};
