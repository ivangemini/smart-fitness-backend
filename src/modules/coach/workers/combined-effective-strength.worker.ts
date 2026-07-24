import {
  COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION,
  type CombinedEffectiveStrengthPlan,
  type CombinedProposalStatus,
  type CombinedSafetyProposalSummary,
  type CombinedStrengthProposalSummary,
} from './combined-coach-proposal.contract.js';

const round = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const unavailableStatus = (
  strength: CombinedStrengthProposalSummary,
  safety: CombinedSafetyProposalSummary,
): CombinedProposalStatus => {
  if (strength.status === 'blocked' || safety.status === 'blocked') {
    return 'blocked';
  }
  if (strength.status === 'needs_input' || safety.status === 'needs_input') {
    return 'needs_input';
  }
  return 'modify';
};

export const deriveCombinedEffectiveStrengthPlan = (input: {
  strength: CombinedStrengthProposalSummary;
  safety: CombinedSafetyProposalSummary;
}): CombinedEffectiveStrengthPlan => {
  const { strength, safety } = input;
  const unresolvedMovementPatterns = [
    ...new Set(
      safety.restrictions
        .filter((restriction) => restriction.action === 'avoid_movement')
        .flatMap((restriction) => restriction.movementPatterns),
    ),
  ].sort();

  if (
    strength.sourceSessionId === null ||
    strength.sets.length === 0 ||
    strength.proposedTonnage === null ||
    strength.status === 'blocked' ||
    strength.status === 'needs_input' ||
    safety.status === 'blocked' ||
    safety.status === 'needs_input'
  ) {
    return {
      policyVersion: COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION,
      status: unavailableStatus(strength, safety),
      sourceSessionId: strength.sourceSessionId,
      loadMultiplier: safety.recommendedLoadMultiplier,
      sets: [],
      proposedTonnage: strength.proposedTonnage,
      effectiveTonnage: null,
      unresolvedMovementPatterns,
      requiresExplicitConfirmation: true,
      automaticApplication: false,
    };
  }

  if (unresolvedMovementPatterns.length > 0) {
    return {
      policyVersion: COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION,
      status: 'blocked',
      sourceSessionId: strength.sourceSessionId,
      loadMultiplier: safety.recommendedLoadMultiplier,
      sets: [],
      proposedTonnage: strength.proposedTonnage,
      effectiveTonnage: null,
      unresolvedMovementPatterns,
      requiresExplicitConfirmation: true,
      automaticApplication: false,
    };
  }

  const sets = strength.sets.map((set) => {
    const maximumAllowedWeight = round(
      set.weight * safety.recommendedLoadMultiplier,
    );
    const effectiveWeight = Math.min(set.weight, maximumAllowedWeight);
    return {
      sourceSetId: set.sourceSetId,
      exerciseId: set.exerciseId,
      exerciseName: set.exerciseName,
      proposedWeight: set.weight,
      maximumAllowedWeight,
      effectiveWeight,
      reps: set.reps,
      targetRpe: set.targetRpe,
      safetyAdjusted: effectiveWeight < set.weight,
    };
  });
  const effectiveTonnage = round(
    sets.reduce((total, set) => total + set.effectiveWeight * set.reps, 0),
  );
  const status: CombinedProposalStatus =
    strength.status === 'modify' ||
    safety.status === 'modify' ||
    sets.some((set) => set.safetyAdjusted)
      ? 'modify'
      : 'ready';

  return {
    policyVersion: COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION,
    status,
    sourceSessionId: strength.sourceSessionId,
    loadMultiplier: safety.recommendedLoadMultiplier,
    sets,
    proposedTonnage: strength.proposedTonnage,
    effectiveTonnage,
    unresolvedMovementPatterns: [],
    requiresExplicitConfirmation: true,
    automaticApplication: false,
  };
};
