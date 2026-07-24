import type { CoachRunWithAgents } from '../../../repositories/index.js';
import { deriveCombinedEffectiveStrengthPlan } from './combined-effective-strength.worker.js';
import {
  COMBINED_COACH_PROPOSAL_POLICY_VERSION,
  type CombinedCoachProposalReview,
  type CombinedEffectiveStrengthPlan,
  type CombinedNutritionProposalSummary,
  type CombinedProposalIssue,
  type CombinedProposalPendingAction,
  type CombinedProposalStatus,
  type CombinedSafetyProposalSummary,
  type CombinedStrengthProposalSummary,
} from './combined-coach-proposal.contract.js';
import {
  summarizeCombinedNutrition,
  summarizeCombinedSafety,
  summarizeCombinedStrength,
} from './combined-coach-proposal-summaries.js';

export {
  COMBINED_COACH_PROPOSAL_POLICY_VERSION,
  COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION,
  type CombinedCoachProposalReview,
  type CombinedEffectiveStrengthPlan,
  type CombinedEffectiveStrengthSet,
  type CombinedNutritionProposalSummary,
  type CombinedNutritionTargets,
  type CombinedProposalIssue,
  type CombinedProposalPendingAction,
  type CombinedProposalStatus,
  type CombinedSafetyProposalSummary,
  type CombinedSafetyRestriction,
  type CombinedStrengthProposalSet,
  type CombinedStrengthProposalSummary,
} from './combined-coach-proposal.contract.js';

const finalStatus = (
  strength: CombinedStrengthProposalSummary,
  effectiveStrength: CombinedEffectiveStrengthPlan,
  nutrition: CombinedNutritionProposalSummary,
  safety: CombinedSafetyProposalSummary,
): CombinedProposalStatus => {
  if (
    strength.status === 'blocked' ||
    effectiveStrength.status === 'blocked' ||
    nutrition.status === 'blocked' ||
    safety.status === 'blocked'
  ) {
    return 'blocked';
  }
  if (
    strength.status === 'needs_input' ||
    effectiveStrength.status === 'needs_input' ||
    nutrition.status === 'needs_input' ||
    safety.status === 'needs_input'
  ) {
    return 'needs_input';
  }
  if (
    strength.status === 'modify' ||
    effectiveStrength.status === 'modify' ||
    nutrition.status === 'modify' ||
    safety.status === 'modify'
  ) {
    return 'modify';
  }
  return 'ready';
};

export const evaluateCombinedCoachProposal = (input: {
  strength: CoachRunWithAgents;
  nutrition: CoachRunWithAgents;
  safety: CoachRunWithAgents;
}): CombinedCoachProposalReview => {
  const strength = summarizeCombinedStrength(input.strength);
  const nutrition = summarizeCombinedNutrition(input.nutrition);
  const safety = summarizeCombinedSafety(input.safety);
  const effectiveStrength = deriveCombinedEffectiveStrengthPlan({
    strength,
    safety,
  });
  const status = finalStatus(strength, effectiveStrength, nutrition, safety);
  const issues: CombinedProposalIssue[] = [];
  const pendingActions: CombinedProposalPendingAction[] = [];

  if (strength.status === 'needs_input') {
    issues.push({
      code: 'COMBINED_STRENGTH_PROPOSAL_INPUT_REQUIRED',
      severity: 'input_required',
      domain: 'strength',
      message:
        'A valid deterministic next-workout proposal could not be generated.',
    });
  } else if (strength.status === 'blocked') {
    issues.push({
      code: 'COMBINED_STRENGTH_PROPOSAL_BLOCKED',
      severity: 'hard_block',
      domain: 'strength',
      message: 'The Strength proposal failed its deterministic guardrail.',
    });
  } else {
    pendingActions.push('review_strength_proposal');
    if (strength.status === 'modify') {
      issues.push({
        code: 'COMBINED_STRENGTH_PROPOSAL_REVIEW_REQUIRED',
        severity: 'modify',
        domain: 'strength',
        message:
          'The Strength proposal requires deterministic modification or review.',
      });
    }
  }

  if (nutrition.status === 'needs_input') {
    issues.push({
      code: 'COMBINED_NUTRITION_PROPOSAL_INPUT_REQUIRED',
      severity: 'input_required',
      domain: 'nutrition',
      message:
        'A valid deterministic nutrition target proposal could not be generated.',
    });
  } else if (nutrition.status === 'blocked') {
    issues.push({
      code: 'COMBINED_NUTRITION_PROPOSAL_BLOCKED',
      severity: 'hard_block',
      domain: 'nutrition',
      message:
        'The Nutrition target proposal failed its deterministic guardrail.',
    });
  } else {
    if (nutrition.status === 'modify') {
      issues.push({
        code: 'COMBINED_NUTRITION_PROPOSAL_REVIEW_REQUIRED',
        severity: 'modify',
        domain: 'nutrition',
        message: 'The Nutrition target proposal requires manual review.',
      });
    }
    if (nutrition.changed === true && nutrition.applied === false) {
      pendingActions.push('confirm_nutrition_target');
    }
  }

  if (safety.status === 'needs_input') {
    issues.push({
      code: 'COMBINED_RECOVERY_INPUT_REQUIRED',
      severity: 'input_required',
      domain: 'safety_recovery',
      message: 'A recent recovery check-in with sufficient signals is required.',
    });
  } else if (safety.status === 'blocked') {
    issues.push({
      code: 'COMBINED_TRAINING_BLOCKED',
      severity: 'hard_block',
      domain: 'safety_recovery',
      message: 'An explicit self-reported limitation currently pauses training.',
    });
  } else if (safety.status === 'modify') {
    issues.push({
      code: 'COMBINED_SAFETY_LOAD_CEILING_REQUIRED',
      severity: 'modify',
      domain: 'safety_recovery',
      message:
        'The Strength proposal must respect the deterministic recovery load ceiling.',
    });
  }

  if (effectiveStrength.unresolvedMovementPatterns.length > 0) {
    pendingActions.push('resolve_movement_restrictions');
    issues.push({
      code: 'COMBINED_MOVEMENT_RESTRICTION_UNRESOLVED',
      severity: 'hard_block',
      domain: 'safety_recovery',
      message:
        'The Strength proposal cannot be applied until restricted movement patterns are mapped to its exercises.',
    });
  }

  const strengthAvailable =
    strength.status === 'ready' || strength.status === 'modify';
  const strengthRequiresSafetyAdjustment =
    strengthAvailable && safety.recommendedLoadMultiplier < 1;
  if (
    strengthRequiresSafetyAdjustment &&
    effectiveStrength.status !== 'blocked' &&
    effectiveStrength.status !== 'needs_input'
  ) {
    pendingActions.push('apply_safety_load_ceiling');
  }

  return {
    policyVersion: COMBINED_COACH_PROPOSAL_POLICY_VERSION,
    status,
    strength,
    effectiveStrength,
    nutrition,
    safety,
    maximumStrengthLoadMultiplier: safety.recommendedLoadMultiplier,
    strengthRequiresSafetyAdjustment,
    pendingActions,
    issues,
    requiresExplicitConfirmation: true,
    automaticApplication: false,
  };
};
