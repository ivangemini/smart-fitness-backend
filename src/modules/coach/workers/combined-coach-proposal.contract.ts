import type { CombinedNutritionReconciliation } from './combined-nutrition-reconciliation.worker.js';

export const COMBINED_COACH_PROPOSAL_POLICY_VERSION =
  'combined-coach-proposal-v3';
export const COMBINED_COACH_PROPOSAL_LEGACY_POLICY_VERSION =
  'combined-coach-proposal-v2';
export const COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION =
  'combined-effective-strength-v1';

export type CombinedCoachProposalPolicyVersion =
  | typeof COMBINED_COACH_PROPOSAL_POLICY_VERSION
  | typeof COMBINED_COACH_PROPOSAL_LEGACY_POLICY_VERSION;

export const isSupportedCombinedCoachProposalPolicyVersion = (
  value: unknown,
): value is CombinedCoachProposalPolicyVersion =>
  value === COMBINED_COACH_PROPOSAL_POLICY_VERSION ||
  value === COMBINED_COACH_PROPOSAL_LEGACY_POLICY_VERSION;

export type CombinedProposalStatus =
  | 'ready'
  | 'modify'
  | 'needs_input'
  | 'blocked';

export type CombinedProposalIssue = {
  code: string;
  severity: 'input_required' | 'warning' | 'modify' | 'hard_block';
  domain: 'strength' | 'nutrition' | 'safety_recovery';
  message: string;
};

export type CombinedStrengthProposalSet = {
  sourceSetId: string;
  exerciseId: string;
  exerciseName: string;
  weight: number;
  reps: number;
  targetRpe: number;
  adjustment: 'decrease' | 'maintain' | 'increase';
};

export type CombinedStrengthProposalSummary = {
  runId: string;
  status: CombinedProposalStatus;
  sourceSessionId: string | null;
  sets: CombinedStrengthProposalSet[];
  proposedTonnage: number | null;
  guardrailStatus: 'valid' | 'modify' | 'blocked' | null;
};

export type CombinedSafetyRestriction = {
  limitationId: string;
  action: 'monitor' | 'reduce_load' | 'avoid_movement' | 'pause_training';
  movementPatterns: string[];
  maximumLoadMultiplier: number;
};

export type CombinedEffectiveStrengthSet = {
  sourceSetId: string;
  exerciseId: string;
  exerciseName: string;
  proposedWeight: number;
  maximumAllowedWeight: number;
  effectiveWeight: number;
  reps: number;
  targetRpe: number;
  safetyAdjusted: boolean;
};

export type CombinedEffectiveStrengthPlan = {
  policyVersion: typeof COMBINED_EFFECTIVE_STRENGTH_POLICY_VERSION;
  status: CombinedProposalStatus;
  sourceSessionId: string | null;
  loadMultiplier: number;
  sets: CombinedEffectiveStrengthSet[];
  proposedTonnage: number | null;
  effectiveTonnage: number | null;
  unresolvedMovementPatterns: string[];
  requiresExplicitConfirmation: true;
  automaticApplication: false;
};

export type CombinedNutritionTargets = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

export type CombinedNutritionProposalSummary = {
  runId: string;
  status: CombinedProposalStatus;
  targetId: string | null;
  targetRevision: number | null;
  currentTargets: CombinedNutritionTargets | null;
  proposedTargets: CombinedNutritionTargets | null;
  changed: boolean | null;
  guardrailStatus: 'valid' | 'modify' | 'blocked' | null;
  requiresConfirmation: boolean;
  applied: boolean | null;
};

export type CombinedSafetyProposalSummary = {
  runId: string;
  status: CombinedProposalStatus;
  recommendedLoadMultiplier: number;
  restrictions: CombinedSafetyRestriction[];
  restrictionCount: number;
  issueCount: number;
};

export type CombinedProposalPendingAction =
  | 'review_strength_proposal'
  | 'apply_safety_load_ceiling'
  | 'resolve_movement_restrictions'
  | 'confirm_nutrition_target';

export type CombinedCoachProposalReview = {
  policyVersion: typeof COMBINED_COACH_PROPOSAL_POLICY_VERSION;
  status: CombinedProposalStatus;
  strength: CombinedStrengthProposalSummary;
  effectiveStrength: CombinedEffectiveStrengthPlan;
  nutrition: CombinedNutritionProposalSummary;
  nutritionReconciliation: CombinedNutritionReconciliation;
  safety: CombinedSafetyProposalSummary;
  maximumStrengthLoadMultiplier: number;
  strengthRequiresSafetyAdjustment: boolean;
  pendingActions: CombinedProposalPendingAction[];
  issues: CombinedProposalIssue[];
  requiresExplicitConfirmation: true;
  automaticApplication: false;
};
