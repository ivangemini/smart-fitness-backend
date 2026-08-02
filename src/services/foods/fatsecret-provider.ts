import type {
  FoodItem,
  FoodNutrients,
  FoodProvider,
  FoodProviderName,
} from './types.js';
import {
  FatSecretOAuthClient,
  type FatSecretOAuthClientConfig,
} from './fatsecret-oauth-client.js';
import { AppError } from '../../lib/errors.js';

type ProviderLogger = {
  debug?: (payload: Record<string, unknown>, message?: string) => void;
  info?: (payload: Record<string, unknown>, message?: string) => void;
  warn?: (payload: Record<string, unknown>, message?: string) => void;
};

export type FatSecretProviderConfig = {
  apiBaseUrl: string;
  oauthClient: Pick<FatSecretOAuthClient, 'getAccessToken'>;
  fetchImpl?: typeof fetch;
  logger?: ProviderLogger | undefined;
};

type FatSecretFoodResponse = {
  food_id?: string | number;
  food_name?: string;
  brand_name?: string;
  food_url?: string;
  barcode?: string;
  food_description?: string;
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const normalizeStringArray = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is string => typeof entry === 'string')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }

  return [];
};

const firstServing = (
  food: FatSecretFoodResponse,
): FatSecretServingResponse | undefined => {
  const serving = food.servings?.serving;
  if (Array.isArray(serving)) {
    return serving[0];
  }

  return serving;
};

const extractFoodRecords = (payload: unknown): FatSecretFoodResponse[] => {
  if (!isRecord(payload)) {
    return [];
  }

  if (isRecord(payload.food)) {
    return [payload.food as FatSecretFoodResponse];
  }

  if (isRecord(payload.foods)) {
    const foods = payload.foods.food;
    if (Array.isArray(foods)) {
      return foods.filter(isRecord) as FatSecretFoodResponse[];
    }

    if (isRecord(foods)) {
      return [foods as FatSecretFoodResponse];
    }
  }

  return [];
};

const extractSuggestions = (payload: unknown): string[] => {
  if (!isRecord(payload) || !isRecord(payload.suggestions)) {
    return [];
  }

  return normalizeStringArray(payload.suggestions.suggestion);
};

const extractErrorCode = (payload: unknown): number | string | undefined => {
  if (!isRecord(payload)) {
    return undefined;
  }

  const candidate = isRecord(payload.error)
    ? payload.error
    : isRecord(payload.errors)
      ? isRecord(payload.errors.error)
        ? payload.errors.error
        : payload.errors
      : undefined;

  if (!isRecord(candidate)) {
    return undefined;
  }

  return candidate.code as number | string | undefined;
};

const parseDescriptionNutrients = (
  description: string | undefined,
): FoodNutrients | null => {
  if (!description) {
    return null;
  }

  const calories = description.match(/Calories:\s*([\d.]+)\s*kcal/i);
  const fat = description.match(/Fat:\s*([\d.]+)\s*g/i);
  const carbs = description.match(/Carbs:\s*([\d.]+)\s*g/i);
  const protein = description.match(/Protein:\s*([\d.]+)\s*g/i);

  if (!calories && !fat && !carbs && !protein) {
    return null;
  }

  return {
    calories: toNumber(calories?.[1]) ?? 0,
    protein: toNumber(protein?.[1]) ?? 0,
    carbs: toNumber(carbs?.[1]) ?? 0,
    fat: toNumber(fat?.[1]) ?? 0,
  };
};

const parseDescriptionBase = (
  description: string | undefined,
): '100g' | '100ml' => {
  if (description && /per\s+100\s*ml/i.test(description)) {
    return '100ml';
  }

  return '100g';
};

const scaleToBase = (
  serving: FatSecretServingResponse,
  multiplier: number,
): FoodNutrients => ({
  calories:
    Math.round((toNumber(serving.calories) ?? 0) * multiplier * 10) / 10,
  protein: Math.round((toNumber(serving.protein) ?? 0) * multiplier * 10) / 10,
  carbs:
    Math.round((toNumber(serving.carbohydrate) ?? 0) * multiplier * 10) / 10,
  fat: Math.round((toNumber(serving.fat) ?? 0) * multiplier * 10) / 10,
  ...(toNumber(serving.fiber) === undefined
    ? {}
    : {
        fiber:
          Math.round((toNumber(serving.fiber) ?? 0) * multiplier * 10) / 10,
      }),
  ...(toNumber(serving.sugar) === undefined
    ? {}
    : {
        sugar:
          Math.round((toNumber(serving.sugar) ?? 0) * multiplier * 10) / 10,
      }),
  ...(toNumber(serving.sodium) === undefined
    ? {}
    : {
        sodium:
          Math.round((toNumber(serving.sodium) ?? 0) * multiplier * 10) / 10,
      }),
});

export class FatSecretProvider implements FoodProvider {
  readonly name: FoodProviderName = 'fatsecret';
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: FatSecretProviderConfig) {
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private async requestJson(
    method: string,
    params: Record<string, string>,
    scopeOverride?: string | string[],
  ): Promise<{ status: number; payload: unknown }> {
    const token = await this.config.oauthClient.getAccessToken(scopeOverride);
    const url = new URL(this.config.apiBaseUrl);
    url.searchParams.set('method', method);
    url.searchParams.set('format', 'json');

    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url.toString(), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
    } catch (error) {
      throw new AppError(
        502,
        'FATSECRET_REQUEST_FAILED',
        'Food provider request failed',
        {
          cause: error instanceof Error ? error.name : 'unknown',
        },
      );
    }

    if (response.status === 429) {
      throw new AppError(
        429,
        'FATSECRET_RATE_LIMITED',
        'Food provider rate limited',
        {
          statusCode: response.status,
        },
      );
    }

    if (!response.ok) {
      throw new AppError(
        502,
        'FATSECRET_REQUEST_FAILED',
        'Food provider request failed',
        {
          statusCode: response.status,
        },
      );
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    const errorCode = extractErrorCode(payload);
    if (errorCode !== undefined && `${errorCode}` !== '211') {
      throw new AppError(
        502,
        'FATSECRET_REQUEST_FAILED',
        'Food provider request failed',
        {
          code: `${errorCode}`,
        },
      );
    }

    return { status: response.status, payload };
  }

  async search(query: string): Promise<FoodItem[]> {
    // TODO: Add provider-level response caching only after FatSecret cache limits are confirmed.
    const startedAt = Date.now();
    const queryKind = /^\d+$/.test(query.trim())
      ? 'numeric'
      : /[А-Яа-яЁё]/.test(query)
        ? 'cyrillic'
        : 'latin';

    try {
      const { status, payload } = await this.requestJson('foods.search', {
        search_expression: query,
        max_results: '20',
      });

      const foods = extractFoodRecords(payload).map((food) =>
        this.mapFoodResponse(food),
      );
      this.config.logger?.info?.(
        {
          provider: 'fatsecret',
          operation: 'text_search',
          queryKind,
          queryLength: query.trim().length,
          upstreamStatusCode: status,
          durationMs: Date.now() - startedAt,
          result: foods.length > 0 ? 'success' : 'empty',
          returnedCount: foods.length,
          skippedCount: 0,
          normalizedReason: foods.length > 0 ? 'normalized' : 'no_results',
        },
        'FatSecret text search',
      );

      return foods;
    } catch (error) {
      this.config.logger?.warn?.(
        {
          provider: 'fatsecret',
          operation: 'text_search',
          queryKind,
          queryLength: query.trim().length,
          durationMs: Date.now() - startedAt,
          result:
            error instanceof AppError && error.code === 'FATSECRET_RATE_LIMITED'
              ? 'rate_limited'
              : 'error',
          returnedCount: 0,
          skippedCount: 0,
          normalizedReason:
            error instanceof AppError && error.statusCode === 429
              ? 'rate_limited'
              : error instanceof AppError
                ? error.code
                : 'request_failed',
          upstreamStatusCode:
            error instanceof AppError ? error.statusCode : undefined,
        },
        'FatSecret text search',
      );
      throw error;
    }
  }

  async getByBarcode(barcode: string): Promise<FoodItem | null> {
    const startedAt = Date.now();
    try {
      const { status, payload } = await this.requestJson(
        'food.find_id_for_barcode.v2',
        {
          barcode,
        },
        'barcode',
      );

      if (extractErrorCode(payload) !== undefined) {
        this.config.logger?.info?.(
          {
            provider: 'fatsecret',
            operation: 'barcode_lookup',
            upstreamStatusCode: status,
            durationMs: Date.now() - startedAt,
            result: 'not_found',
            normalizedReason: 'upstream_error_211',
          },
          'FatSecret barcode lookup',
        );
        return null;
      }

      const food = extractFoodRecords(payload)[0];
      if (!food) {
        this.config.logger?.info?.(
          {
            provider: 'fatsecret',
            operation: 'barcode_lookup',
            upstreamStatusCode: status,
            durationMs: Date.now() - startedAt,
            result: 'not_found',
            normalizedReason: 'empty_food_result',
          },
          'FatSecret barcode lookup',
        );
        return null;
      }

      this.config.logger?.info?.(
        {
          provider: 'fatsecret',
          operation: 'barcode_lookup',
          upstreamStatusCode: status,
          durationMs: Date.now() - startedAt,
          result: 'success',
          normalizedReason: 'normalized',
        },
        'FatSecret barcode lookup',
      );

      return this.mapFoodResponse(food);
    } catch (error) {
      this.config.logger?.warn?.(
        {
          provider: 'fatsecret',
          operation: 'barcode_lookup',
          durationMs: Date.now() - startedAt,
          result:
            error instanceof AppError && error.code === 'FATSECRET_RATE_LIMITED'
              ? 'rate_limited'
              : 'error',
          normalizedReason:
            error instanceof AppError ? error.code : 'request_failed',
          upstreamStatusCode:
            error instanceof AppError ? error.statusCode : undefined,
        },
        'FatSecret barcode lookup',
      );
      throw error;
    }
  }

  async getById(id: string): Promise<FoodItem | null> {
    void id;
    // TODO: Wire food detail lookup through the isolated FatSecret client without exposing credentials.
    return null;
  }

  async autocomplete(query: string): Promise<string[]> {
    const { payload } = await this.requestJson(
      'foods.autocomplete.v2',
      {
        expression: query,
        max_results: '10',
      },
      'premier',
    );

    if (extractErrorCode(payload) !== undefined) {
      return [];
    }

    return extractSuggestions(payload);
  }

  mapFoodResponse(food: FatSecretFoodResponse): FoodItem {
    const sourceId = String(food.food_id ?? '');
    const serving = firstServing(food);
    const metricAmount = serving
      ? toNumber(serving.metric_serving_amount)
      : undefined;
    const metricUnit = serving?.metric_serving_unit?.toLowerCase();
    const descriptionNutrients = parseDescriptionNutrients(
      food.food_description,
    );
    const servingBase =
      metricUnit === 'ml'
        ? '100ml'
        : parseDescriptionBase(food.food_description);
    const multiplier =
      metricAmount && metricAmount > 0 ? 100 / metricAmount : 1;
    const nutrients = serving
      ? scaleToBase(serving, multiplier)
      : (descriptionNutrients ?? { calories: 0, protein: 0, carbs: 0, fat: 0 });
    const defaultUnit = servingBase === '100ml' ? 'ml' : 'g';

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
      ...(servingBase === '100ml'
        ? { nutrientsPer100ml: nutrients }
        : { nutrientsPer100g: nutrients }),
      servings: serving
        ? [
            {
              id: String(serving.serving_id ?? `${sourceId}:serving`),
              label:
                serving.serving_description ??
                (servingBase === '100ml' ? '100 ml' : '100 g'),
              quantity: metricAmount ?? 100,
              unit: metricUnit === 'ml' ? 'ml' : defaultUnit,
              ...(metricUnit === 'ml'
                ? { milliliters: metricAmount ?? 100 }
                : { grams: metricAmount ?? 100 }),
            },
          ]
        : [
            {
              id: '100',
              label: servingBase === '100ml' ? '100 ml' : '100 g',
              quantity: 100,
              unit: defaultUnit,
              ...(servingBase === '100ml'
                ? { milliliters: 100 }
                : { grams: 100 }),
            },
          ],
      verified: false,
      attribution: {
        provider: 'fatsecret',
        text: 'Food data provided by FatSecret. Attribution required where displayed.',
        ...(food.food_url ? { url: food.food_url } : {}),
      },
    };
  }

  isConfigured(): boolean {
    return Boolean(this.config.apiBaseUrl);
  }
}

export const createFatSecretProvider = (config: {
  FATSECRET_CLIENT_ID?: string | undefined;
  FATSECRET_CLIENT_SECRET?: string | undefined;
  FATSECRET_SCOPE?: string | undefined;
  FATSECRET_TOKEN_URL?: string | undefined;
  FATSECRET_API_BASE_URL?: string | undefined;
  logger?: ProviderLogger | undefined;
}): FatSecretProvider | null => {
  const clientId = config.FATSECRET_CLIENT_ID?.trim();
  const clientSecret = config.FATSECRET_CLIENT_SECRET?.trim();
  const scope = config.FATSECRET_SCOPE?.trim() || 'basic';
  const tokenUrl =
    config.FATSECRET_TOKEN_URL?.trim() ||
    'https://oauth.fatsecret.com/connect/token';
  const apiBaseUrl = config.FATSECRET_API_BASE_URL?.trim();

  if (!clientId || !clientSecret || !tokenUrl || !apiBaseUrl) {
    return null;
  }

  const oauthConfig: FatSecretOAuthClientConfig = {
    clientId,
    clientSecret,
    scope,
    tokenUrl,
  };

  return new FatSecretProvider({
    apiBaseUrl,
    oauthClient: new FatSecretOAuthClient(oauthConfig),
    logger: config.logger,
  });
};
