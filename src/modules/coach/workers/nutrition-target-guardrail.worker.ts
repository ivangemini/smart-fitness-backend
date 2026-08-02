import type { NutritionTotals } from './nutrition-math.worker.js';
import {
  calculateMacroCalories,
  NUTRITION_TARGET_MATH_TOLERANCE_KCAL,
  type NutritionTargetProposal,
} from './nutrition-target-proposal.worker.js';

export const NUTRITION_TARGET_GUARDRAIL_POLICY_VERSION =
  'nutrition-target-guardrail-v1';

export type NutritionTargetGuardrailIssue = {
  code: string;
  severity: 'warning' | 'block';
  field: keyof NutritionTotals | 'macroCalories';
  message: string;
};

export type NutritionTargetGuardrailResult = {
  policyVersion: typeof NUTRITION_TARGET_GUARDRAIL_POLICY_VERSION;
  status: 'valid' | 'modify' | 'blocked';
  issues: NutritionTargetGuardrailIssue[];
  currentTargets: NutritionTotals;
  proposedTargets: NutritionTotals;
  changes: NutritionTotals;
  proposedMacroCalories: number;
  calorieMathMismatch: number;
  requiresConfirmation: true;
  approvedForAutomaticApply: false;
};

type FieldLimit = {
  softAbsolute: number;
  hardAbsolute: number;
  softPercent: number;
  hardPercent: number;
  percentFloor: number;
};

const LIMITS: Record<keyof NutritionTotals, FieldLimit> = {
  calories: {
    softAbsolute: 150,
    hardAbsolute: 300,
    softPercent: 5,
    hardPercent: 10,
    percentFloor: 1_200,
  },
  protein: {
    softAbsolute: 20,
    hardAbsolute: 40,
    softPercent: 15,
    hardPercent: 25,
    percentFloor: 50,
  },
  carbs: {
    softAbsolute: 40,
    hardAbsolute: 80,
    softPercent: 20,
    hardPercent: 30,
    percentFloor: 100,
  },
  fats: {
    softAbsolute: 12,
    hardAbsolute: 25,
    softPercent: 15,
    hardPercent: 25,
    percentFloor: 40,
  },
};

const round = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const isValidTarget = (target: NutritionTotals): boolean =>
  Object.values(target).every(
    (value) => Number.isInteger(value) && value >= 0,
  ) && target.calories >= 1;

const addChangeIssue = (
  issues: NutritionTargetGuardrailIssue[],
  field: keyof NutritionTotals,
  current: number,
  proposed: number,
): void => {
  const absolute = Math.abs(proposed - current);
  const limit = LIMITS[field];
  const percent =
    (absolute / Math.max(Math.abs(current), limit.percentFloor)) * 100;

  if (absolute > limit.hardAbsolute || percent > limit.hardPercent) {
    issues.push({
      code: `NUTRITION_${field.toUpperCase()}_CHANGE_BLOCKED`,
      severity: 'block',
      field,
      message: `${field} change exceeds the hard proposal limit.`,
    });
    return;
  }

  if (absolute > limit.softAbsolute || percent > limit.softPercent) {
    issues.push({
      code: `NUTRITION_${field.toUpperCase()}_CHANGE_REVIEW`,
      severity: 'warning',
      field,
      message: `${field} change requires manual review.`,
    });
  }
};

export const validateNutritionTargetProposal = (
  proposal: NutritionTargetProposal,
): NutritionTargetGuardrailResult => {
  const issues: NutritionTargetGuardrailIssue[] = [];
  const { currentTargets, proposedTargets } = proposal;

  if (!isValidTarget(currentTargets) || !isValidTarget(proposedTargets)) {
    issues.push({
      code: 'NUTRITION_TARGET_VALUES_INVALID',
      severity: 'block',
      field: 'calories',
      message:
        'Targets must use finite non-negative integers and positive calories.',
    });
  } else {
    (Object.keys(LIMITS) as Array<keyof NutritionTotals>).forEach((field) =>
      addChangeIssue(
        issues,
        field,
        currentTargets[field],
        proposedTargets[field],
      ),
    );
  }

  const proposedMacroCalories = calculateMacroCalories(proposedTargets);
  const calorieMathMismatch = proposedTargets.calories - proposedMacroCalories;
  const absoluteMismatch = Math.abs(calorieMathMismatch);
  if (absoluteMismatch > 75) {
    issues.push({
      code: 'NUTRITION_MACRO_CALORIE_MISMATCH_BLOCKED',
      severity: 'block',
      field: 'macroCalories',
      message: 'Proposed macros do not reconcile with proposed calories.',
    });
  } else if (absoluteMismatch > NUTRITION_TARGET_MATH_TOLERANCE_KCAL) {
    issues.push({
      code: 'NUTRITION_MACRO_CALORIE_MISMATCH_REVIEW',
      severity: 'warning',
      field: 'macroCalories',
      message: 'Proposed macros require another reconciliation pass.',
    });
  }

  const status = issues.some((issue) => issue.severity === 'block')
    ? 'blocked'
    : issues.some((issue) => issue.severity === 'warning')
      ? 'modify'
      : 'valid';

  return {
    policyVersion: NUTRITION_TARGET_GUARDRAIL_POLICY_VERSION,
    status,
    issues,
    currentTargets,
    proposedTargets,
    changes: proposal.changes,
    proposedMacroCalories,
    calorieMathMismatch: round(calorieMathMismatch),
    requiresConfirmation: true,
    approvedForAutomaticApply: false,
  };
};
