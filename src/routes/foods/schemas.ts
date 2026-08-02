import { z } from 'zod';

export const foodSearchQuerySchema = z.object({
  q: z.string().trim().max(160).default(''),
});

export const foodAutocompleteQuerySchema = z.object({
  q: z.string().trim().max(160).default(''),
});

export const foodIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(240),
});

export const foodBarcodeParamsSchema = z.object({
  barcode: z.string().trim().min(1).max(64),
});

export const foodCustomBarcodeParamsSchema = z.object({
  barcode: z
    .string()
    .trim()
    .regex(/^\d{12,13}$/, 'Barcode must be 12 or 13 digits'),
});

export const foodCustomBarcodeRequestSchema = z.object({
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().min(1).max(160).optional(),
  servingUnit: z.enum(['g', 'ml']).default('g'),
  caloriesPer100g: z.number().finite().min(0).max(1000),
  proteinPer100g: z.number().finite().min(0).max(100),
  fatPer100g: z.number().finite().min(0).max(100),
  carbsPer100g: z.number().finite().min(0).max(100),
  imageUrl: z.string().url().optional(),
});

const foodProviderSchema = z.enum([
  'cache',
  'local',
  'fatsecret',
  'openfoodfacts',
  'custom',
]);
const foodOriginalProviderSchema = z.enum([
  'local',
  'fatsecret',
  'openfoodfacts',
  'custom',
]);

const foodNutrientsSchema = z.object({
  calories: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
  fiber: z.number().optional(),
  sugar: z.number().optional(),
  sodium: z.number().optional(),
});

const foodServingSchema = z.object({
  id: z.string(),
  label: z.string(),
  quantity: z.number(),
  unit: z.string(),
  grams: z.number().optional(),
  milliliters: z.number().optional(),
});

export const foodItemSchema = z.object({
  id: z.string(),
  source: z.object({
    provider: foodProviderSchema,
    sourceId: z.string(),
    originalProvider: foodOriginalProviderSchema.optional(),
    originalSourceId: z.string().optional(),
  }),
  barcode: z.string().optional(),
  name: z.string(),
  brand: z.string().optional(),
  servingBase: z.enum(['100g', '100ml']),
  nutrientsPer100g: foodNutrientsSchema.optional(),
  nutrientsPer100ml: foodNutrientsSchema.optional(),
  servings: z.array(foodServingSchema),
  verified: z.boolean(),
  attribution: z
    .object({
      provider: z.string(),
      text: z.string(),
      url: z.string().url().optional(),
    })
    .optional(),
});

export const foodSearchResponseSchema = z.object({
  foods: z.array(foodItemSchema),
});

export const foodAutocompleteResponseSchema = z.object({
  suggestions: z.array(z.string()),
});

export type FoodSearchQuery = z.infer<typeof foodSearchQuerySchema>;
export type FoodCustomBarcodeRequest = z.infer<
  typeof foodCustomBarcodeRequestSchema
>;
