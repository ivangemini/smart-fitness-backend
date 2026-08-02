export type FoodProviderName =
  'local' | 'fatsecret' | 'openfoodfacts' | 'custom';
export type FoodSourceProviderName = FoodProviderName | 'cache';

export type FoodNutrients = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  sodium?: number;
};

export type FoodServing = {
  id: string;
  label: string;
  quantity: number;
  unit: string;
  grams?: number;
  milliliters?: number;
};

export type FoodItem = {
  id: string;
  source: {
    provider: FoodSourceProviderName;
    sourceId: string;
    originalProvider?: FoodProviderName;
    originalSourceId?: string;
  };
  barcode?: string;
  name: string;
  brand?: string;
  servingBase: '100g' | '100ml';
  nutrientsPer100g?: FoodNutrients;
  nutrientsPer100ml?: FoodNutrients;
  servings: FoodServing[];
  verified: boolean;
  attribution?: {
    provider: string;
    text: string;
    url?: string;
  };
};

export type FoodProvider = {
  readonly name: FoodProviderName;
  search(query: string): Promise<FoodItem[]>;
  getByBarcode(barcode: string): Promise<FoodItem | null>;
  getById(id: string): Promise<FoodItem | null>;
  autocomplete(query: string): Promise<string[]>;
};
