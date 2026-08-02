import { describe, expect, it } from 'vitest';

import {
  NUTRITION_AGENT_CONTEXT_SCHEMA_VERSION,
  NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION,
  nutritionAgentContextSchema,
  nutritionAgentOutputSchema,
} from './nutrition-agent.contract.js';

const context = {
  schemaVersion: NUTRITION_AGENT_CONTEXT_SCHEMA_VERSION,
  goal: 'fat_loss' as const,
  currentTarget: { calories: 2_200, protein: 170, carbs: 250, fats: 70 },
  deterministicMetrics: {
    bmrCalories: 1_700,
    tdeeCalories: 2_500,
    goalAdjustedCalories: 2_200,
    permissibleCalories: { min: 2_050, max: 2_350 },
    proteinGrams: { min: 150, max: 190 },
    fatGrams: { min: 55, max: 85 },
  },
  adherence: {
    lookbackDays: 14,
    trackedDays: 12,
    coveragePercent: 85.71,
    averageTrackedCalories: 2_240,
    averageTrackedProtein: 168,
    weightTrendKgPerWeek: -0.3,
  },
  policy: {
    maximumCalorieChange: 150,
    minimumAdjustmentCadenceDays: 7,
    maximumAdjustmentCadenceDays: 21,
  },
};

const output = {
  schemaVersion: NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION,
  strategy: 'reduce' as const,
  calorieTarget: 2_200,
  macros: { protein: 170, carbs: 250, fats: 70 },
  adjustmentCadenceDays: 14,
  rationaleCodes: ['goal_energy_delta', 'weight_trend'] as const,
  caveatCodes: ['target_requires_confirmation'] as const,
  dataQuality: 'strong' as const,
  confidence: 0.86,
  userSummary:
    'Keep the current calorie target and reassess after two weeks of consistent tracking.',
};

describe('nutrition agent contract', () => {
  it('accepts deterministic context and a strict structured output', () => {
    expect(nutritionAgentContextSchema.parse(context)).toEqual(context);
    expect(nutritionAgentOutputSchema.parse(output)).toEqual(output);
  });

  it('rejects context ranges with an inverted minimum and maximum', () => {
    const invalid = {
      ...context,
      deterministicMetrics: {
        ...context.deterministicMetrics,
        permissibleCalories: { min: 2_400, max: 2_000 },
      },
    };

    expect(nutritionAgentContextSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects unknown output fields and out-of-range confidence', () => {
    expect(
      nutritionAgentOutputSchema.safeParse({
        ...output,
        confidence: 1.2,
        hiddenReasoning: 'not allowed',
      }).success,
    ).toBe(false);
  });

  it('rejects outputs that omit machine-actionable rationale codes', () => {
    expect(
      nutritionAgentOutputSchema.safeParse({
        ...output,
        rationaleCodes: [],
      }).success,
    ).toBe(false);
  });
});
