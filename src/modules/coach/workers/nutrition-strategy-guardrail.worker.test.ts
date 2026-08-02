import { describe, expect, it } from 'vitest';

import type {
  NutritionAgentContext,
  NutritionAgentOutput,
} from '../agents/nutrition-agent.contract.js';
import {
  toNutritionStrategyValidationIssues,
  validateNutritionStrategyProposal,
} from './nutrition-strategy-guardrail.worker.js';

const context: NutritionAgentContext = {
  schemaVersion: 1,
  goal: 'fat_loss',
  currentTarget: { calories: 2_200, protein: 170, carbs: 250, fats: 70 },
  deterministicMetrics: {
    bmrCalories: 1_669,
    tdeeCalories: 2_587,
    goalAdjustedCalories: 2_147,
    permissibleCalories: { min: 2_047, max: 2_247 },
    proteinGrams: { min: 126, max: 168 },
    fatGrams: { min: 42, max: 70 },
  },
  adherence: {
    lookbackDays: 14,
    trackedDays: 10,
    coveragePercent: 71.43,
    averageTrackedCalories: 2_240,
    averageTrackedProtein: 168,
    weightTrendKgPerWeek: null,
  },
  policy: {
    maximumCalorieChange: 150,
    minimumAdjustmentCadenceDays: 7,
    maximumAdjustmentCadenceDays: 21,
  },
};

const proposal: NutritionAgentOutput = {
  schemaVersion: 'nutrition-strategy-v1',
  strategy: 'reduce',
  calorieTarget: 2_200,
  macros: { protein: 160, carbs: 250, fats: 62 },
  adjustmentCadenceDays: 14,
  rationaleCodes: ['goal_energy_delta', 'current_target_continuity'],
  caveatCodes: ['target_requires_confirmation'],
  dataQuality: 'sufficient',
  confidence: 0.82,
  userSummary:
    'Keep calories stable while preserving protein and fat policy ranges.',
};

describe('nutrition strategy guardrail', () => {
  it('validates a bounded mathematically consistent strategy proposal', () => {
    const result = validateNutritionStrategyProposal(context, proposal);

    expect(result).toEqual({
      policyVersion: 'nutrition-strategy-guardrail-v1',
      status: 'valid',
      calculatedMacroCalories: 2_198,
      calorieMathMismatch: 2,
      issues: [],
      requiresConfirmation: true,
      approvedForAutomaticApply: false,
    });
  });

  it('returns typed repair issues for policy-range and cadence violations', () => {
    const result = validateNutritionStrategyProposal(context, {
      ...proposal,
      calorieTarget: 2_400,
      macros: { protein: 100, carbs: 300, fats: 35 },
      adjustmentCadenceDays: 30,
    });

    expect(result.status).toBe('blocked');
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'NUTRITION_STRATEGY_CALORIES_OUTSIDE_RANGE',
      'NUTRITION_STRATEGY_PROTEIN_OUTSIDE_RANGE',
      'NUTRITION_STRATEGY_FATS_OUTSIDE_RANGE',
      'NUTRITION_STRATEGY_CALORIE_CHANGE_TOO_LARGE',
      'NUTRITION_STRATEGY_CADENCE_OUTSIDE_POLICY',
      'NUTRITION_STRATEGY_MACRO_CALORIES_BLOCKED',
    ]);
    expect(toNutritionStrategyValidationIssues(result)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'calorieTarget',
          code: 'NUTRITION_STRATEGY_CALORIES_OUTSIDE_RANGE',
        }),
        expect.objectContaining({
          path: 'macros',
          code: 'NUTRITION_STRATEGY_MACRO_CALORIES_BLOCKED',
        }),
      ]),
    );
  });

  it('marks a moderate macro-calorie mismatch as modify rather than valid', () => {
    const result = validateNutritionStrategyProposal(context, {
      ...proposal,
      macros: { protein: 160, carbs: 240, fats: 62 },
    });

    expect(result.status).toBe('modify');
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: 'NUTRITION_STRATEGY_MACRO_CALORIES_REVIEW',
        severity: 'modify',
      }),
    ]);
  });
});
