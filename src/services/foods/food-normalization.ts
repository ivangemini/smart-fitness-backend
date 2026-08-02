import type {
  FoodItem,
  FoodNutrients,
  FoodProviderName,
  FoodSourceProviderName,
  FoodServing,
} from './types.js';

export type NormalizedFoodSource = {
  provider: FoodProviderName;
  sourceId: string;
  barcode?: string;
  originalProvider?: FoodProviderName;
  originalSourceId?: string;
};

export type NormalizedFoodProduct = {
  source: NormalizedFoodSource;
  name: string;
  brand?: string;
  barcode?: string;
  servingBase: '100g' | '100ml';
  nutrientsPer100g?: FoodNutrients;
  nutrientsPer100ml?: FoodNutrients;
  servings: FoodServing[];
  verified: boolean;
  attribution?: FoodItem['attribution'];
  imageUrl?: string | undefined;
  rawPayload?: Record<string, unknown>;
  confidence: 'high' | 'medium' | 'low';
};

export type BarcodeKind = 'upc12' | 'ean13';

export const normalizeBarcode = (input: string): string =>
  input.replace(/\s+/g, '').trim();

export const detectBarcodeKind = (barcode: string): BarcodeKind | null => {
  if (/^\d{12}$/.test(barcode)) {
    return 'upc12';
  }

  if (/^\d{13}$/.test(barcode)) {
    return 'ean13';
  }

  return null;
};

export const isSupportedBarcode = (barcode: string): boolean =>
  detectBarcodeKind(barcode) !== null;

export const isEuEanPrefix = (barcode: string): boolean => {
  if (!/^\d{13}$/.test(barcode)) {
    return false;
  }

  const prefix2 = Number.parseInt(barcode.slice(0, 2), 10);
  const prefix3 = Number.parseInt(barcode.slice(0, 3), 10);

  return (
    (prefix3 >= 300 && prefix3 <= 379) ||
    (prefix2 >= 40 && prefix2 <= 44) ||
    (prefix3 >= 400 && prefix3 <= 440) ||
    (prefix3 >= 460 && prefix3 <= 469) ||
    prefix3 === 481 ||
    prefix3 === 482 ||
    (prefix3 >= 500 && prefix3 <= 509) ||
    (prefix3 >= 540 && prefix3 <= 549) ||
    prefix3 === 590 ||
    (prefix3 >= 690 && prefix3 <= 699) ||
    (prefix3 >= 800 && prefix3 <= 839) ||
    (prefix3 >= 840 && prefix3 <= 849)
  );
};

export const isUsCanadaPrefix = (barcode: string): boolean => {
  if (!/^\d{13}$/.test(barcode)) {
    return false;
  }

  const prefix2 = Number.parseInt(barcode.slice(0, 2), 10);
  return prefix2 >= 0 && prefix2 <= 13;
};

export const foodNutrientsComplete = (
  nutrients: FoodNutrients | undefined,
): nutrients is FoodNutrients =>
  Boolean(
    nutrients &&
    Number.isFinite(nutrients.calories) &&
    Number.isFinite(nutrients.protein) &&
    Number.isFinite(nutrients.carbs) &&
    Number.isFinite(nutrients.fat),
  );

export const buildFoodItem = (product: NormalizedFoodProduct): FoodItem => ({
  id: `${product.source.provider}:${product.source.sourceId}`,
  source: {
    provider: product.source.provider as FoodSourceProviderName,
    sourceId: product.source.sourceId,
    ...(product.source.originalProvider
      ? { originalProvider: product.source.originalProvider }
      : {}),
    ...(product.source.originalSourceId
      ? { originalSourceId: product.source.originalSourceId }
      : {}),
  },
  ...(product.barcode ? { barcode: product.barcode } : {}),
  name: product.name,
  ...(product.brand ? { brand: product.brand } : {}),
  servingBase: product.servingBase,
  ...(product.nutrientsPer100g
    ? { nutrientsPer100g: product.nutrientsPer100g }
    : {}),
  ...(product.nutrientsPer100ml
    ? { nutrientsPer100ml: product.nutrientsPer100ml }
    : {}),
  servings: product.servings,
  verified: product.verified,
  ...(product.attribution ? { attribution: product.attribution } : {}),
});

export const pickBarcodeSearchOrder = (barcode: string): FoodProviderName[] => {
  const kind = detectBarcodeKind(barcode);
  if (kind === 'upc12') {
    return ['fatsecret', 'openfoodfacts', 'local'];
  }

  if (kind === 'ean13') {
    if (isUsCanadaPrefix(barcode)) {
      return ['fatsecret', 'openfoodfacts', 'local'];
    }

    if (isEuEanPrefix(barcode)) {
      return ['openfoodfacts', 'fatsecret', 'local'];
    }

    return ['openfoodfacts', 'fatsecret', 'local'];
  }

  return ['local'];
};

export const toSafeJson = (
  value: unknown,
  maxBytes = 48_000,
): unknown | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== 'object') {
    return undefined;
  }

  try {
    const json = JSON.stringify(value);
    if (!json || Buffer.byteLength(json, 'utf8') > maxBytes) {
      return undefined;
    }

    return JSON.parse(json) as unknown;
  } catch {
    return undefined;
  }
};
