import { z } from 'zod';

export const NUTRITION_AGENT_CONTEXT_SCHEMA_VERSION = 1 as const;
export const NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION =
  'nutrition-strategy-v1' as const;
export const NUTRITION_AGENT_PROMPT_VERSION =
  'nutrition-strategy-prompt-v1' as const;

const nutritionTotalsSchema = z
  .object({
    calories: z.number().int().positive().max(10_000),
    protein: z.number().int().nonnegative().max(1_000),
    carbs: z.number().int().nonnegative().max(2_000),
    fats: z.number().int().nonnegative().max(500),
  })
  .strict();

const rangeSchema = z
  .object({
    min: z.number().finite().nonnegative(),
    max: z.number().finite().nonnegative(),
  })
  .strict()
  .refine((value) => value.max >= value.min, {
    message: 'Range max must be greater than or equal to min',
  });

export const nutritionAgentContextSchema = z
  .object({
    schemaVersion: z.literal(NUTRITION_AGENT_CONTEXT_SCHEMA_VERSION),
    goal: z.enum(['maintain', 'fat_loss', 'muscle_gain', 'recomposition']),
    currentTarget: nutritionTotalsSchema.nullable(),
    deterministicMetrics: z
      .object({
        bmrCalories: z.number().finite().positive().max(10_000),
        tdeeCalories: z.number().finite().positive().max(20_000),
        goalAdjustedCalories: z.number().finite().positive().max(20_000),
        permissibleCalories: rangeSchema,
        proteinGrams: rangeSchema,
        fatGrams: rangeSchema,
      })
      .strict(),
    adherence: z
      .object({
        lookbackDays: z.number().int().min(3).max(31),
        trackedDays: z.number().int().min(3).max(31),
        coveragePercent: z.number().finite().min(0).max(100),
        averageTrackedCalories: z.number().finite().nonnegative().max(20_000),
        averageTrackedProtein: z.number().finite().nonnegative().max(1_000),
        weightTrendKgPerWeek: z.number().finite().min(-10).max(10).nullable(),
      })
      .strict(),
    policy: z
      .object({
        maximumCalorieChange: z.number().int().min(0).max(1_000),
        minimumAdjustmentCadenceDays: z.number().int().min(3).max(30),
        maximumAdjustmentCadenceDays: z.number().int().min(7).max(60),
      })
      .strict()
      .refine(
        (value) =>
          value.maximumAdjustmentCadenceDays >=
          value.minimumAdjustmentCadenceDays,
        {
          message:
            'Maximum cadence must be greater than or equal to minimum cadence',
        },
      ),
  })
  .strict();

export const nutritionAgentOutputSchema = z
  .object({
    schemaVersion: z.literal(NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION),
    strategy: z.enum(['maintain', 'reduce', 'increase', 'recompose']),
    calorieTarget: z.number().int().positive().max(10_000),
    macros: z
      .object({
        protein: z.number().int().nonnegative().max(1_000),
        carbs: z.number().int().nonnegative().max(2_000),
        fats: z.number().int().nonnegative().max(500),
      })
      .strict(),
    adjustmentCadenceDays: z.number().int().min(3).max(60),
    rationaleCodes: z
      .array(
        z.enum([
          'goal_energy_delta',
          'weight_trend',
          'tracked_intake',
          'protein_floor',
          'fat_floor',
          'adherence_stability',
          'current_target_continuity',
        ]),
      )
      .min(1)
      .max(8),
    caveatCodes: z
      .array(
        z.enum([
          'limited_tracking_coverage',
          'weight_trend_unavailable',
          'short_observation_window',
          'target_requires_confirmation',
        ]),
      )
      .max(8),
    dataQuality: z.enum(['partial', 'sufficient', 'strong']),
    confidence: z.number().finite().min(0).max(1),
    userSummary: z.string().trim().min(1).max(800),
  })
  .strict();

export type NutritionAgentContext = z.infer<typeof nutritionAgentContextSchema>;
export type NutritionAgentOutput = z.infer<typeof nutritionAgentOutputSchema>;
