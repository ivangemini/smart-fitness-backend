export const COMBINED_NUTRITION_RECONCILIATION_POLICY_VERSION =
  'combined-nutrition-reconciliation-v1';

export type CombinedNutritionReconciliationStatus =
  | 'aligned'
  | 'needs_review'
  | 'not_applicable'
  | 'blocked';

export type CombinedNutritionReconciliationReason =
  | 'macro_only_energy_preserved'
  | 'nutrition_proposal_unchanged'
  | 'reduced_training_load_observed'
  | 'normal_training_load_observed'
  | 'energy_change_policy_unavailable'
  | 'nutrition_proposal_unavailable'
  | 'combined_safety_blocked';

export type CombinedNutritionReconciliation = {
  policyVersion: typeof COMBINED_NUTRITION_RECONCILIATION_POLICY_VERSION;
  status: CombinedNutritionReconciliationStatus;
  decision: 'preserve_proposal' | 'hold_for_review' | 'not_applicable' | 'blocked';
  currentCalories: number | null;
  proposedCalories: number | null;
  energyDeltaCalories: number | null;
  safetyLoadMultiplier: number;
  effectiveTrainingLoadRatio: number | null;
  reasonCodes: CombinedNutritionReconciliationReason[];
  approvedForConfirmation: boolean;
  requiresExplicitConfirmation: true;
  automaticApplication: false;
};

type NutritionTargets = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

export type CombinedNutritionReconciliationInput = {
  nutrition: {
    status: 'ready' | 'modify' | 'needs_input' | 'blocked';
    currentTargets: NutritionTargets | null;
    proposedTargets: NutritionTargets | null;
    changed: boolean | null;
  };
  effectiveStrength: {
    status: 'ready' | 'modify' | 'needs_input' | 'blocked';
    loadMultiplier: number;
    proposedTonnage: number | null;
    effectiveTonnage: number | null;
  };
  safety: {
    status: 'ready' | 'modify' | 'needs_input' | 'blocked';
    recommendedLoadMultiplier: number;
  };
};

const round = (value: number, decimals = 4): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const assertMultiplier = (value: number, field: string): number => {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`Invalid Combined Nutrition reconciliation field: ${field}`);
  }
  return value;
};

const assertCalories = (value: number, field: string): number => {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`Invalid Combined Nutrition reconciliation field: ${field}`);
  }
  return value;
};

const calculateTrainingLoadRatio = (input: {
  proposedTonnage: number | null;
  effectiveTonnage: number | null;
}): number | null => {
  if (input.proposedTonnage === null && input.effectiveTonnage === null) return null;
  if (
    input.proposedTonnage === null ||
    input.effectiveTonnage === null ||
    !Number.isFinite(input.proposedTonnage) ||
    !Number.isFinite(input.effectiveTonnage) ||
    input.proposedTonnage <= 0 ||
    input.effectiveTonnage < 0 ||
    input.effectiveTonnage > input.proposedTonnage
  ) {
    throw new Error('Invalid Combined Nutrition reconciliation tonnage');
  }
  return round(input.effectiveTonnage / input.proposedTonnage);
};

export const reconcileCombinedNutrition = (
  input: CombinedNutritionReconciliationInput,
): CombinedNutritionReconciliation => {
  const safetyLoadMultiplier = assertMultiplier(
    input.safety.recommendedLoadMultiplier,
    'safety.recommendedLoadMultiplier',
  );
  const effectiveLoadMultiplier = assertMultiplier(
    input.effectiveStrength.loadMultiplier,
    'effectiveStrength.loadMultiplier',
  );
  if (safetyLoadMultiplier !== effectiveLoadMultiplier) {
    throw new Error('Combined Nutrition reconciliation load multipliers disagree');
  }

  const effectiveTrainingLoadRatio = calculateTrainingLoadRatio(
    input.effectiveStrength,
  );
  const blocked =
    input.nutrition.status === 'blocked' ||
    input.safety.status === 'blocked' ||
    input.effectiveStrength.status === 'blocked';
  if (blocked) {
    return {
      policyVersion: COMBINED_NUTRITION_RECONCILIATION_POLICY_VERSION,
      status: 'blocked',
      decision: 'blocked',
      currentCalories: input.nutrition.currentTargets?.calories ?? null,
      proposedCalories: input.nutrition.proposedTargets?.calories ?? null,
      energyDeltaCalories: null,
      safetyLoadMultiplier,
      effectiveTrainingLoadRatio,
      reasonCodes: ['combined_safety_blocked'],
      approvedForConfirmation: false,
      requiresExplicitConfirmation: true,
      automaticApplication: false,
    };
  }

  const current = input.nutrition.currentTargets;
  const proposed = input.nutrition.proposedTargets;
  if (
    input.nutrition.status === 'needs_input' ||
    input.effectiveStrength.status === 'needs_input' ||
    input.safety.status === 'needs_input' ||
    !current ||
    !proposed ||
    input.nutrition.changed === null
  ) {
    return {
      policyVersion: COMBINED_NUTRITION_RECONCILIATION_POLICY_VERSION,
      status: 'not_applicable',
      decision: 'not_applicable',
      currentCalories: current?.calories ?? null,
      proposedCalories: proposed?.calories ?? null,
      energyDeltaCalories: null,
      safetyLoadMultiplier,
      effectiveTrainingLoadRatio,
      reasonCodes: ['nutrition_proposal_unavailable'],
      approvedForConfirmation: false,
      requiresExplicitConfirmation: true,
      automaticApplication: false,
    };
  }

  const currentCalories = assertCalories(current.calories, 'nutrition.currentCalories');
  const proposedCalories = assertCalories(proposed.calories, 'nutrition.proposedCalories');
  const energyDeltaCalories = proposedCalories - currentCalories;
  const trainingReason: CombinedNutritionReconciliationReason =
    safetyLoadMultiplier < 1 ||
    (effectiveTrainingLoadRatio !== null && effectiveTrainingLoadRatio < 1)
      ? 'reduced_training_load_observed'
      : 'normal_training_load_observed';

  if (energyDeltaCalories !== 0) {
    return {
      policyVersion: COMBINED_NUTRITION_RECONCILIATION_POLICY_VERSION,
      status: 'needs_review',
      decision: 'hold_for_review',
      currentCalories,
      proposedCalories,
      energyDeltaCalories,
      safetyLoadMultiplier,
      effectiveTrainingLoadRatio,
      reasonCodes: ['energy_change_policy_unavailable', trainingReason],
      approvedForConfirmation: false,
      requiresExplicitConfirmation: true,
      automaticApplication: false,
    };
  }

  return {
    policyVersion: COMBINED_NUTRITION_RECONCILIATION_POLICY_VERSION,
    status: 'aligned',
    decision: 'preserve_proposal',
    currentCalories,
    proposedCalories,
    energyDeltaCalories: 0,
    safetyLoadMultiplier,
    effectiveTrainingLoadRatio,
    reasonCodes: [
      input.nutrition.changed
        ? 'macro_only_energy_preserved'
        : 'nutrition_proposal_unchanged',
      trainingReason,
    ],
    approvedForConfirmation: true,
    requiresExplicitConfirmation: true,
    automaticApplication: false,
  };
};
