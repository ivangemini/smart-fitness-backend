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

const foodProviderSchema = z.enum(['cache', 'local', 'fatsecret', 'openfoodfacts', 'custom']);
const foodOriginalProviderSchema = z.enum(['local', 'fatsecret', 'openfoodfacts', 'custom']);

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
