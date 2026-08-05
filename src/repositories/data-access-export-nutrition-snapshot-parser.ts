import { z } from 'zod';

import { ValidationRepositoryError } from '../lib/repository-errors.js';

const sourceSchema = z.enum([
  'manual',
  'local',
  'fatsecret',
  'openfoodfacts',
  'custom',
  'usda',
]);

const attributionSchema = z
  .object({
    provider: z.string().trim().min(1).max(160),
    text: z.string().trim().min(1).max(1_000),
    url: z.string().trim().url().max(2_000).optional(),
  })
  .strict();

const optionalNonnegative = z.coerce
  .number()
  .finite()
  .nonnegative()
  .max(1_000_000)
  .optional();
const optionalPositive = z.coerce
  .number()
  .finite()
  .positive()
  .max(1_000_000)
  .optional();

const foodEntryDataSchema = z
  .object({
    schemaVersion: z.literal(1),
    attribution: attributionSchema.optional(),
    baseCalories: optionalNonnegative,
    baseProtein: optionalNonnegative,
    baseCarbs: optionalNonnegative,
    baseFats: optionalNonnegative,
  })
  .strict();

const mealTemplateItemSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(200),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
    brandName: z.string().trim().min(1).max(160).optional(),
    calories: z.coerce.number().int().nonnegative().max(100_000),
    protein: z.coerce.number().finite().nonnegative().max(10_000),
    carbs: z.coerce.number().finite().nonnegative().max(10_000),
    fats: z.coerce.number().finite().nonnegative().max(10_000),
    baseCalories: optionalNonnegative,
    baseProtein: optionalNonnegative,
    baseCarbs: optionalNonnegative,
    baseFats: optionalNonnegative,
    source: sourceSchema,
    externalId: z.string().trim().min(1).max(200).optional(),
    attribution: attributionSchema.optional(),
    servingSize: optionalPositive,
    servingUnit: z.string().trim().min(1).max(64).optional(),
    quantity: optionalPositive,
    createdAt: z.string().datetime(),
  })
  .strict();

const mealTemplateSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    items: z.array(mealTemplateItemSchema).min(1).max(200),
  })
  .strict();

const nutritionLibrarySnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    libraryId: z.string().trim().min(1).max(512),
    kind: z.enum(['custom', 'provider-favorite']),
    name: z.string().trim().min(1).max(240),
    brandName: z.string().trim().max(240).optional(),
    calories: z.number().finite().min(0).max(100_000),
    protein: z.number().finite().min(0).max(10_000),
    carbs: z.number().finite().min(0).max(10_000),
    fats: z.number().finite().min(0).max(10_000),
    servingSize: z.number().finite().positive().max(1_000_000),
    servingUnit: z.string().trim().min(1).max(80),
    quantity: z.string().trim().min(1).max(80),
    source: z.string().trim().min(1).max(120),
    externalId: z.string().trim().max(512).optional(),
    attribution: z.record(z.string(), z.unknown()).optional(),
    savedAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
    revision: z.number().int().min(0),
  })
  .strict();

export type ParsedMealTemplateItem = {
  name: string;
  date: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  brandName: string | null;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  source: z.infer<typeof sourceSchema>;
  servingSize: number | null;
  servingUnit: string | null;
  quantity: number | null;
  createdAt: Date;
};

export type ParsedNutritionLibraryItem = {
  kind: 'custom' | 'provider-favorite';
  name: string;
  brandName: string | null;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  servingSize: number;
  servingUnit: string;
  quantity: string;
  source: string;
  savedAt: Date;
  updatedAt: Date;
};

const invalidSnapshot = (
  kind: 'food_entry' | 'meal_template' | 'nutrition_library_item',
): ValidationRepositoryError =>
  new ValidationRepositoryError('Malformed nutrition export snapshot', {
    recordKind: kind,
  });

export const assertValidFoodEntryData = (value: unknown): void => {
  const parsed = foodEntryDataSchema.safeParse(value);
  if (!parsed.success) throw invalidSnapshot('food_entry');
};

export const parseMealTemplateSnapshot = (
  value: unknown,
  expectedItemCount: number,
): readonly ParsedMealTemplateItem[] => {
  const parsed = mealTemplateSnapshotSchema.safeParse(value);
  if (!parsed.success || parsed.data.items.length !== expectedItemCount) {
    throw invalidSnapshot('meal_template');
  }

  const itemIds = new Set<string>();
  return parsed.data.items.map((item) => {
    if (itemIds.has(item.id)) throw invalidSnapshot('meal_template');
    itemIds.add(item.id);
    return {
      name: item.name,
      date: item.date,
      mealType: item.mealType,
      brandName: item.brandName ?? null,
      calories: item.calories,
      protein: item.protein,
      carbs: item.carbs,
      fats: item.fats,
      source: item.source,
      servingSize: item.servingSize ?? null,
      servingUnit: item.servingUnit ?? null,
      quantity: item.quantity ?? null,
      createdAt: new Date(item.createdAt),
    };
  });
};

export const parseNutritionLibrarySnapshot = (
  value: unknown,
  expectedKind: string,
  expectedName: string,
): ParsedNutritionLibraryItem => {
  const parsed = nutritionLibrarySnapshotSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.kind !== expectedKind ||
    parsed.data.name !== expectedName
  ) {
    throw invalidSnapshot('nutrition_library_item');
  }

  return {
    kind: parsed.data.kind,
    name: parsed.data.name,
    brandName: parsed.data.brandName ?? null,
    calories: parsed.data.calories,
    protein: parsed.data.protein,
    carbs: parsed.data.carbs,
    fats: parsed.data.fats,
    servingSize: parsed.data.servingSize,
    servingUnit: parsed.data.servingUnit,
    quantity: parsed.data.quantity,
    source: parsed.data.source,
    savedAt: new Date(parsed.data.savedAt),
    updatedAt: new Date(parsed.data.updatedAt),
  };
};
