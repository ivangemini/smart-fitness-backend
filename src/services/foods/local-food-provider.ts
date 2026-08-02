import type { FoodItem, FoodProvider, FoodProviderName } from './types.js';

const localFoods: FoodItem[] = [
  {
    id: 'local:chicken-breast',
    source: {
      provider: 'local',
      sourceId: 'chicken-breast',
    },
    name: 'Chicken breast',
    brand: 'Smart Fitness fixture',
    servingBase: '100g',
    nutrientsPer100g: {
      calories: 165,
      protein: 31,
      carbs: 0,
      fat: 3.6,
      fiber: 0,
    },
    servings: [
      { id: '100g', label: '100 g', quantity: 100, unit: 'g', grams: 100 },
    ],
    verified: true,
    attribution: {
      provider: 'local',
      text: 'Smart Fitness local fixture data for development and fallback use.',
    },
  },
  {
    id: 'local:oats',
    source: {
      provider: 'local',
      sourceId: 'oats',
    },
    barcode: '000000000001',
    name: 'Oats',
    brand: 'Smart Fitness fixture',
    servingBase: '100g',
    nutrientsPer100g: {
      calories: 389,
      protein: 16.9,
      carbs: 66.3,
      fat: 6.9,
      fiber: 10.6,
    },
    servings: [
      { id: '100g', label: '100 g', quantity: 100, unit: 'g', grams: 100 },
      { id: '40g', label: '40 g serving', quantity: 40, unit: 'g', grams: 40 },
    ],
    verified: true,
    attribution: {
      provider: 'local',
      text: 'Smart Fitness local fixture data for development and fallback use.',
    },
  },
  {
    id: 'local:whole-milk',
    source: {
      provider: 'local',
      sourceId: 'whole-milk',
    },
    barcode: '000000000002',
    name: 'Whole milk',
    brand: 'Smart Fitness fixture',
    servingBase: '100ml',
    nutrientsPer100ml: {
      calories: 61,
      protein: 3.2,
      carbs: 4.8,
      fat: 3.3,
      sugar: 5.1,
    },
    servings: [
      {
        id: '100ml',
        label: '100 ml',
        quantity: 100,
        unit: 'ml',
        milliliters: 100,
      },
      {
        id: 'cup',
        label: '1 cup',
        quantity: 240,
        unit: 'ml',
        milliliters: 240,
      },
    ],
    verified: true,
    attribution: {
      provider: 'local',
      text: 'Smart Fitness local fixture data for development and fallback use.',
    },
  },
];

const normalize = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export class LocalFoodProvider implements FoodProvider {
  readonly name: FoodProviderName = 'local';

  async search(query: string): Promise<FoodItem[]> {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) {
      return [];
    }

    return localFoods.filter((food) => {
      const haystack = normalize(
        [food.name, food.brand, food.barcode, food.source.sourceId]
          .filter(Boolean)
          .join(' '),
      );
      return haystack.includes(normalizedQuery);
    });
  }

  async getByBarcode(barcode: string): Promise<FoodItem | null> {
    return localFoods.find((food) => food.barcode === barcode) ?? null;
  }

  async getById(id: string): Promise<FoodItem | null> {
    return (
      localFoods.find(
        (food) => food.id === id || food.source.sourceId === id,
      ) ?? null
    );
  }

  async autocomplete(query: string): Promise<string[]> {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) {
      return [];
    }

    const suggestions = localFoods
      .filter((food) =>
        normalize(
          [food.name, food.brand, food.barcode, food.source.sourceId]
            .filter(Boolean)
            .join(' '),
        ).includes(normalizedQuery),
      )
      .map((food) => food.name);

    return Array.from(new Set(suggestions));
  }
}
