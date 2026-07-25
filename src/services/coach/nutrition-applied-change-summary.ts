import { z } from 'zod';

export const NUTRITION_APPLIED_CHANGE_SUMMARY_SCHEMA_VERSION = 1 as const;

export const nutritionAppliedTargetValuesSchema = z
  .object({
    calories: z.number().int().positive(),
    protein: z.number().int().nonnegative(),
    carbs: z.number().int().nonnegative(),
    fats: z.number().int().nonnegative(),
  })
  .strict();

export const nutritionAppliedRationaleCodeSchema = z.enum([
  'already_consistent',
  'macro_calorie_mismatch',
  'goal_alignment',
  'energy_balance_trend',
  'macro_distribution',
  'adherence_pattern',
  'training_support',
  'recovery_support',
]);

export const nutritionAppliedChangeSummarySchema = z
  .object({
    schemaVersion: z.literal(NUTRITION_APPLIED_CHANGE_SUMMARY_SCHEMA_VERSION),
    kind: z.literal('nutrition_targets'),
    before: nutritionAppliedTargetValuesSchema,
    after: nutritionAppliedTargetValuesSchema,
    rationaleCodes: z
      .array(nutritionAppliedRationaleCodeSchema)
      .min(1)
      .max(8),
    policyReferences: z
      .array(z.string().trim().min(1).max(80))
      .min(1)
      .max(8),
  })
  .strict();

export type NutritionAppliedTargetValues = z.infer<
  typeof nutritionAppliedTargetValuesSchema
>;
export type NutritionAppliedChangeSummary = z.infer<
  typeof nutritionAppliedChangeSummarySchema
>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const unique = <T extends string>(values: T[]): T[] => [...new Set(values)];

export const buildNutritionAppliedChangeSummary = (input: {
  result: unknown;
  before: NutritionAppliedTargetValues;
  after: NutritionAppliedTargetValues;
}): NutritionAppliedChangeSummary => {
  if (!isRecord(input.result) || !isRecord(input.result.proposal)) {
    throw new Error('Nutrition applied change summary requires a proposal result');
  }

  let rationaleCodes: string[];
  let policyReferences: string[];
  if (input.result.kind === 'nutrition-target-proposal') {
    rationaleCodes = [String(input.result.proposal.reason ?? '')];
    policyReferences = [
      String(input.result.proposal.policyVersion ?? ''),
      isRecord(input.result.guardrail)
        ? String(input.result.guardrail.policyVersion ?? '')
        : '',
    ];
  } else if (input.result.kind === 'nutrition-strategy-proposal') {
    rationaleCodes = Array.isArray(input.result.proposal.rationaleCodes)
      ? input.result.proposal.rationaleCodes.map(String)
      : [];
    policyReferences = [
      String(input.result.proposal.schemaVersion ?? ''),
      isRecord(input.result.guardrail)
        ? String(input.result.guardrail.policyVersion ?? '')
        : '',
    ];
  } else {
    throw new Error('Unsupported Nutrition applied change summary result');
  }

  return nutritionAppliedChangeSummarySchema.parse({
    schemaVersion: NUTRITION_APPLIED_CHANGE_SUMMARY_SCHEMA_VERSION,
    kind: 'nutrition_targets',
    before: input.before,
    after: input.after,
    rationaleCodes: unique(rationaleCodes.filter(Boolean)),
    policyReferences: unique(policyReferences.filter(Boolean)),
  });
};

export const parseNutritionAppliedChangeSummary = (
  value: unknown,
): NutritionAppliedChangeSummary =>
  nutritionAppliedChangeSummarySchema.parse(value);
