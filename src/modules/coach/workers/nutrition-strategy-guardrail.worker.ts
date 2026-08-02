import type {
  NutritionAgentContext,
  NutritionAgentOutput,
} from '../agents/nutrition-agent.contract.js';
import type { StructuredModelValidationIssue } from '../agents/structured-model-client.js';

export const NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION =
  'nutrition-strategy-guardrail-v1';
export const NUTRITION_STRATEGY_MACRO_TOLERANCE_KCAL = 25;

export type NutritionStrategyGuardrailIssue = {
  code: string;
  severity: 'modify' | 'block';
  path: string;
  message: string;
};

export type NutritionStrategyGuardrailResult = {
  policyVersion: typeof NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION;
  status: 'valid' | 'modify' | 'blocked';
  calculatedMacroCalories: number;
  calorieMathMismatch: number;
  issues: NutritionStrategyGuardrailIssue[];
  requiresConfirmation: true;
  approvedForAutomaticApply: false;
};

const calculateMacroCalories = (output: NutritionAgentOutput): number =>
  output.macros.protein * 4 + output.macros.carbs * 4 + output.macros.fats * 9;

const addRangeIssue = (input: {
  issues: NutritionStrategyGuardrailIssue[];
  path: string;
  value: number;
  min: number;
  max: number;
  code: string;
  label: string;
}): void => {
  if (input.value < input.min || input.value > input.max) {
    input.issues.push({
      code: input.code,
      severity: 'modify',
      path: input.path,
      message: `${input.label} must remain between ${input.min} and ${input.max}.`,
    });
  }
};

export const validateNutritionStrategyProposal = (
  context: NutritionAgentContext,
  output: NutritionAgentOutput,
): NutritionStrategyGuardrailResult => {
  const issues: NutritionStrategyGuardrailIssue[] = [];
  const deterministic = context.deterministicMetrics;

  addRangeIssue({
    issues,
    path: 'calorieTarget',
    value: output.calorieTarget,
    min: deterministic.permissibleCalories.min,
    max: deterministic.permissibleCalories.max,
    code: 'NUTRITION_STRATEGY_CALORIES_OUTSIDE_RANGE',
    label: 'Calorie target',
  });
  addRangeIssue({
    issues,
    path: 'macros.protein',
    value: output.macros.protein,
    min: deterministic.proteinGrams.min,
    max: deterministic.proteinGrams.max,
    code: 'NUTRITION_STRATEGY_PROTEIN_OUTSIDE_RANGE',
    label: 'Protein',
  });
  addRangeIssue({
    issues,
    path: 'macros.fats',
    value: output.macros.fats,
    min: deterministic.fatGrams.min,
    max: deterministic.fatGrams.max,
    code: 'NUTRITION_STRATEGY_FATS_OUTSIDE_RANGE',
    label: 'Fats',
  });

  if (context.currentTarget) {
    const change = Math.abs(
      output.calorieTarget - context.currentTarget.calories,
    );
    if (change > context.policy.maximumCalorieChange) {
      issues.push({
        code: 'NUTRITION_STRATEGY_CALORIE_CHANGE_TOO_LARGE',
        severity: 'modify',
        path: 'calorieTarget',
        message: `Calorie change must not exceed ${context.policy.maximumCalorieChange} kcal from the current target.`,
      });
    }
  }

  if (
    output.adjustmentCadenceDays <
      context.policy.minimumAdjustmentCadenceDays ||
    output.adjustmentCadenceDays > context.policy.maximumAdjustmentCadenceDays
  ) {
    issues.push({
      code: 'NUTRITION_STRATEGY_CADENCE_OUTSIDE_POLICY',
      severity: 'modify',
      path: 'adjustmentCadenceDays',
      message: `Adjustment cadence must remain between ${context.policy.minimumAdjustmentCadenceDays} and ${context.policy.maximumAdjustmentCadenceDays} days.`,
    });
  }

  const calculatedMacroCalories = calculateMacroCalories(output);
  const calorieMathMismatch = output.calorieTarget - calculatedMacroCalories;
  const absoluteMismatch = Math.abs(calorieMathMismatch);
  if (absoluteMismatch > 75) {
    issues.push({
      code: 'NUTRITION_STRATEGY_MACRO_CALORIES_BLOCKED',
      severity: 'block',
      path: 'macros',
      message:
        'Macro calories materially disagree with the proposed calorie target.',
    });
  } else if (absoluteMismatch > NUTRITION_STRATEGY_MACRO_TOLERANCE_KCAL) {
    issues.push({
      code: 'NUTRITION_STRATEGY_MACRO_CALORIES_REVIEW',
      severity: 'modify',
      path: 'macros',
      message:
        'Macro calories must be reconciled with the proposed calorie target.',
    });
  }

  const status = issues.some((issue) => issue.severity === 'block')
    ? 'blocked'
    : issues.length > 0
      ? 'modify'
      : 'valid';

  return {
    policyVersion: NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION,
    status,
    calculatedMacroCalories,
    calorieMathMismatch,
    issues,
    requiresConfirmation: true,
    approvedForAutomaticApply: false,
  };
};

export const toNutritionStrategyValidationIssues = (
  result: NutritionStrategyGuardrailResult,
): StructuredModelValidationIssue[] =>
  result.issues.map((issue) => ({
    path: issue.path,
    code: issue.code,
    message: issue.message,
  }));
