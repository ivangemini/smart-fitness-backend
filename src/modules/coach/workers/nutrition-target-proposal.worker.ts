import type { NutritionTotals } from './nutrition-math.worker.js';

export const NUTRITION_TARGET_PROPOSAL_POLICY_VERSION =
  'nutrition-target-proposal-v1';
export const NUTRITION_TARGET_MATH_TOLERANCE_KCAL = 25;
export const NUTRITION_TARGET_UNRECONCILABLE_CODE =
  'NUTRITION_TARGET_UNRECONCILABLE' as const;

export type NutritionTargetProposal = {
  policyVersion: typeof NUTRITION_TARGET_PROPOSAL_POLICY_VERSION;
  proposalType: 'macro_reconciliation';
  currentTargets: NutritionTotals;
  proposedTargets: NutritionTotals;
  changes: NutritionTotals;
  currentMacroCalories: number;
  proposedMacroCalories: number;
  calorieMathMismatchBefore: number;
  calorieMathMismatchAfter: number;
  changed: boolean;
  reason: 'already_consistent' | 'macro_calorie_mismatch';
  requiresConfirmation: true;
};

export class NutritionTargetProposalRejectedError extends Error {
  readonly code = NUTRITION_TARGET_UNRECONCILABLE_CODE;
  readonly details: {
    currentTargets: NutritionTotals;
    calorieMathMismatch: number;
  };

  constructor(currentTargets: NutritionTotals, calorieMathMismatch: number) {
    super(
      'Nutrition target mismatch cannot be reconciled without negative macros',
    );
    this.name = 'NutritionTargetProposalRejectedError';
    this.details = { currentTargets, calorieMathMismatch };
  }
}

type MacroField = 'protein' | 'carbs' | 'fats';

type Candidate = {
  field: MacroField;
  targets: NutritionTotals;
  macroCalories: number;
  mismatch: number;
  score: number;
};

const MACRO_KCAL_PER_GRAM: Record<MacroField, number> = {
  protein: 4,
  carbs: 4,
  fats: 9,
};

const CHANGE_PENALTY: Record<MacroField, number> = {
  protein: 4,
  carbs: 1,
  fats: 4,
};

const assertTarget = (target: NutritionTotals): NutritionTotals => {
  const normalized = {
    calories: Math.round(target.calories),
    protein: Math.round(target.protein),
    carbs: Math.round(target.carbs),
    fats: Math.round(target.fats),
  };

  if (
    !Object.values(normalized).every(Number.isFinite) ||
    normalized.calories < 1 ||
    normalized.protein < 0 ||
    normalized.carbs < 0 ||
    normalized.fats < 0
  ) {
    throw new Error(
      'Nutrition targets must contain finite non-negative integer macros',
    );
  }

  return normalized;
};

export const calculateMacroCalories = (target: NutritionTotals): number =>
  target.protein * 4 + target.carbs * 4 + target.fats * 9;

const createCandidate = (
  current: NutritionTotals,
  field: MacroField,
  calorieMismatch: number,
): Candidate | null => {
  const gramsDelta = Math.round(calorieMismatch / MACRO_KCAL_PER_GRAM[field]);
  const nextValue = current[field] + gramsDelta;
  if (nextValue < 0) {
    return null;
  }

  const targets = { ...current, [field]: nextValue };
  const macroCalories = calculateMacroCalories(targets);
  const mismatch = current.calories - macroCalories;
  const score =
    Math.abs(mismatch) * 1_000 + Math.abs(gramsDelta) * CHANGE_PENALTY[field];

  return { field, targets, macroCalories, mismatch, score };
};

const subtractTargets = (
  next: NutritionTotals,
  current: NutritionTotals,
): NutritionTotals => ({
  calories: next.calories - current.calories,
  protein: next.protein - current.protein,
  carbs: next.carbs - current.carbs,
  fats: next.fats - current.fats,
});

export const createNutritionTargetProposal = (
  rawTarget: NutritionTotals,
): NutritionTargetProposal => {
  const currentTargets = assertTarget(rawTarget);
  const currentMacroCalories = calculateMacroCalories(currentTargets);
  const calorieMathMismatchBefore =
    currentTargets.calories - currentMacroCalories;

  if (
    Math.abs(calorieMathMismatchBefore) <= NUTRITION_TARGET_MATH_TOLERANCE_KCAL
  ) {
    return {
      policyVersion: NUTRITION_TARGET_PROPOSAL_POLICY_VERSION,
      proposalType: 'macro_reconciliation',
      currentTargets,
      proposedTargets: currentTargets,
      changes: { calories: 0, protein: 0, carbs: 0, fats: 0 },
      currentMacroCalories,
      proposedMacroCalories: currentMacroCalories,
      calorieMathMismatchBefore,
      calorieMathMismatchAfter: calorieMathMismatchBefore,
      changed: false,
      reason: 'already_consistent',
      requiresConfirmation: true,
    };
  }

  const candidates = (Object.keys(MACRO_KCAL_PER_GRAM) as MacroField[])
    .map((field) =>
      createCandidate(currentTargets, field, calorieMathMismatchBefore),
    )
    .filter((candidate): candidate is Candidate => candidate !== null)
    .sort(
      (left, right) =>
        left.score - right.score ||
        CHANGE_PENALTY[left.field] - CHANGE_PENALTY[right.field] ||
        left.field.localeCompare(right.field),
    );
  const selected = candidates[0];
  if (!selected) {
    throw new NutritionTargetProposalRejectedError(
      currentTargets,
      calorieMathMismatchBefore,
    );
  }

  return {
    policyVersion: NUTRITION_TARGET_PROPOSAL_POLICY_VERSION,
    proposalType: 'macro_reconciliation',
    currentTargets,
    proposedTargets: selected.targets,
    changes: subtractTargets(selected.targets, currentTargets),
    currentMacroCalories,
    proposedMacroCalories: selected.macroCalories,
    calorieMathMismatchBefore,
    calorieMathMismatchAfter: selected.mismatch,
    changed: true,
    reason: 'macro_calorie_mismatch',
    requiresConfirmation: true,
  };
};
