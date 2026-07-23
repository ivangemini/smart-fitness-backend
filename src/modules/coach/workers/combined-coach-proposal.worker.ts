import type { CoachRunWithAgents } from '../../../repositories/index.js';

export const COMBINED_COACH_PROPOSAL_POLICY_VERSION =
  'combined-coach-proposal-v1';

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
  restrictionCount: number;
  issueCount: number;
};

export type CombinedProposalPendingAction =
  | 'review_strength_proposal'
  | 'apply_safety_load_ceiling'
  | 'confirm_nutrition_target';

export type CombinedCoachProposalReview = {
  policyVersion: typeof COMBINED_COACH_PROPOSAL_POLICY_VERSION;
  status: CombinedProposalStatus;
  strength: CombinedStrengthProposalSummary;
  nutrition: CombinedNutritionProposalSummary;
  safety: CombinedSafetyProposalSummary;
  maximumStrengthLoadMultiplier: number;
  strengthRequiresSafetyAdjustment: boolean;
  pendingActions: CombinedProposalPendingAction[];
  issues: CombinedProposalIssue[];
  requiresExplicitConfirmation: true;
  automaticApplication: false;
};

const CANONICAL_RPE = new Set([6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readString = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Invalid combined proposal field: ${field}`);
  }
  return value.trim();
};

const readNonnegative = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid combined proposal field: ${field}`);
  }
  return value;
};

const readInteger = (
  value: unknown,
  field: string,
  minimum = 0,
): number => {
  const parsed = readNonnegative(value, field);
  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new Error(`Invalid combined proposal field: ${field}`);
  }
  return parsed;
};

const readGuardrailStatus = (
  value: unknown,
  field: string,
): 'valid' | 'modify' | 'blocked' => {
  if (value !== 'valid' && value !== 'modify' && value !== 'blocked') {
    throw new Error(`Invalid combined proposal field: ${field}`);
  }
  return value;
};

const statusFromGuardrail = (
  value: 'valid' | 'modify' | 'blocked',
): CombinedProposalStatus =>
  value === 'valid' ? 'ready' : value === 'modify' ? 'modify' : 'blocked';

const assertChild = (
  child: CoachRunWithAgents,
  domain: 'strength' | 'nutrition' | 'safety_recovery',
  requestType: string,
): Record<string, unknown> => {
  if (child.run.domain !== domain || child.run.requestType !== requestType) {
    throw new Error(`Invalid combined proposal child: ${domain}`);
  }
  if (child.run.status !== 'completed' && child.run.status !== 'rejected') {
    throw new Error(`Combined proposal child is not terminal: ${domain}`);
  }
  if (!isRecord(child.run.result)) {
    throw new Error(`Combined proposal child has no result: ${domain}`);
  }
  return child.run.result;
};

const summarizeStrength = (
  child: CoachRunWithAgents,
): CombinedStrengthProposalSummary => {
  const result = assertChild(child, 'strength', 'next_workout_proposal');
  if (result.kind === 'strength-run-rejected') {
    return {
      runId: child.run.id,
      status: 'needs_input',
      sourceSessionId: null,
      sets: [],
      proposedTonnage: null,
      guardrailStatus: null,
    };
  }
  if (
    result.kind !== 'strength-next-workout-proposal' ||
    !isRecord(result.proposal) ||
    !isRecord(result.guardrail) ||
    !Array.isArray(result.proposal.sets) ||
    !Array.isArray(result.guardrail.issues)
  ) {
    throw new Error('Invalid completed strength proposal result');
  }

  const sourceSessionId = readString(
    result.proposal.sourceSessionId,
    'strength.sourceSessionId',
  );
  const sourceSetIds = new Set<string>();
  const sets = result.proposal.sets.map(
    (value, index): CombinedStrengthProposalSet => {
      if (!isRecord(value)) {
        throw new Error(`Invalid combined proposal field: strength.sets.${index}`);
      }
      const sourceSetId = readString(
        value.sourceSetId,
        `strength.sets.${index}.sourceSetId`,
      );
      if (sourceSetIds.has(sourceSetId)) {
        throw new Error('Combined strength proposal contains duplicate sourceSetId');
      }
      sourceSetIds.add(sourceSetId);
      const targetRpe = readNonnegative(
        value.targetRpe,
        `strength.sets.${index}.targetRpe`,
      );
      if (!CANONICAL_RPE.has(targetRpe)) {
        throw new Error(
          `Invalid combined proposal field: strength.sets.${index}.targetRpe`,
        );
      }
      const adjustment = value.adjustment;
      if (
        adjustment !== 'decrease' &&
        adjustment !== 'maintain' &&
        adjustment !== 'increase'
      ) {
        throw new Error(
          `Invalid combined proposal field: strength.sets.${index}.adjustment`,
        );
      }
      return {
        sourceSetId,
        exerciseId: readString(
          value.exerciseId,
          `strength.sets.${index}.exerciseId`,
        ),
        exerciseName: readString(
          value.exerciseName,
          `strength.sets.${index}.exerciseName`,
        ),
        weight: readNonnegative(
          value.weight,
          `strength.sets.${index}.weight`,
        ),
        reps: readInteger(value.reps, `strength.sets.${index}.reps`, 1),
        targetRpe,
        adjustment,
      };
    },
  );
  if (sets.length === 0) {
    throw new Error('Combined strength proposal must contain at least one set');
  }

  const guardrailStatus = readGuardrailStatus(
    result.guardrail.status,
    'strength.guardrail.status',
  );
  const status = statusFromGuardrail(guardrailStatus);
  if (
    (child.run.status === 'completed' && status === 'blocked') ||
    (child.run.status === 'rejected' && status !== 'blocked')
  ) {
    throw new Error('Combined strength proposal terminal status is inconsistent');
  }

  return {
    runId: child.run.id,
    status,
    sourceSessionId,
    sets,
    proposedTonnage: readNonnegative(
      result.guardrail.proposedTonnage,
      'strength.guardrail.proposedTonnage',
    ),
    guardrailStatus,
  };
};

const readTargets = (
  value: unknown,
  field: string,
): CombinedNutritionTargets => {
  if (!isRecord(value)) {
    throw new Error(`Invalid combined proposal field: ${field}`);
  }
  const calories = readInteger(value.calories, `${field}.calories`, 1);
  const protein = readInteger(value.protein, `${field}.protein`);
  const carbs = readInteger(value.carbs, `${field}.carbs`);
  const fats = readInteger(value.fats, `${field}.fats`);
  return { calories, protein, carbs, fats };
};

const summarizeNutrition = (
  child: CoachRunWithAgents,
): CombinedNutritionProposalSummary => {
  const result = assertChild(child, 'nutrition', 'nutrition_target_proposal');
  if (result.kind === 'nutrition-run-rejected') {
    return {
      runId: child.run.id,
      status: 'needs_input',
      targetId: null,
      targetRevision: null,
      currentTargets: null,
      proposedTargets: null,
      changed: null,
      guardrailStatus: null,
      requiresConfirmation: false,
      applied: null,
    };
  }
  if (
    result.kind !== 'nutrition-target-proposal' ||
    !isRecord(result.proposal) ||
    !isRecord(result.guardrail) ||
    !Array.isArray(result.guardrail.issues)
  ) {
    throw new Error('Invalid completed nutrition proposal result');
  }
  if (
    result.requiresConfirmation !== true ||
    result.proposal.requiresConfirmation !== true ||
    result.guardrail.requiresConfirmation !== true ||
    result.guardrail.approvedForAutomaticApply !== false ||
    typeof result.applied !== 'boolean' ||
    typeof result.proposal.changed !== 'boolean'
  ) {
    throw new Error('Invalid nutrition proposal confirmation boundary');
  }

  const guardrailStatus = readGuardrailStatus(
    result.guardrail.status,
    'nutrition.guardrail.status',
  );
  const status = statusFromGuardrail(guardrailStatus);
  if (
    (child.run.status === 'completed' && status === 'blocked') ||
    (child.run.status === 'rejected' && status !== 'blocked')
  ) {
    throw new Error('Combined nutrition proposal terminal status is inconsistent');
  }

  return {
    runId: child.run.id,
    status,
    targetId: readString(result.targetId, 'nutrition.targetId'),
    targetRevision: readInteger(
      result.targetRevision,
      'nutrition.targetRevision',
    ),
    currentTargets: readTargets(
      result.proposal.currentTargets,
      'nutrition.currentTargets',
    ),
    proposedTargets: readTargets(
      result.proposal.proposedTargets,
      'nutrition.proposedTargets',
    ),
    changed: result.proposal.changed,
    guardrailStatus,
    requiresConfirmation: true,
    applied: result.applied,
  };
};

const summarizeSafety = (
  child: CoachRunWithAgents,
): CombinedSafetyProposalSummary => {
  const result = assertChild(child, 'safety_recovery', 'safety_recovery_review');
  const expectedKind =
    child.run.status === 'rejected'
      ? 'safety-recovery-run-rejected'
      : 'safety-recovery-review';
  if (result.kind !== expectedKind || !isRecord(result.readiness)) {
    throw new Error('Invalid safety recovery proposal result');
  }
  const readiness = result.readiness;
  const status = readiness.status;
  if (
    status !== 'ready' &&
    status !== 'modify' &&
    status !== 'needs_input' &&
    status !== 'blocked'
  ) {
    throw new Error('Invalid combined proposal field: safety.status');
  }
  if (
    !Array.isArray(readiness.restrictions) ||
    !Array.isArray(readiness.issues) ||
    readiness.approvedForAutomaticApply !== false
  ) {
    throw new Error('Invalid safety recovery proposal collections');
  }
  const multiplier = readNonnegative(
    readiness.recommendedLoadMultiplier,
    'safety.recommendedLoadMultiplier',
  );
  if (multiplier > 1) {
    throw new Error('Invalid safety recovery proposal load multiplier');
  }
  return {
    runId: child.run.id,
    status,
    recommendedLoadMultiplier: multiplier,
    restrictionCount: readiness.restrictions.length,
    issueCount: readiness.issues.length,
  };
};

const finalStatus = (
  strength: CombinedStrengthProposalSummary,
  nutrition: CombinedNutritionProposalSummary,
  safety: CombinedSafetyProposalSummary,
): CombinedProposalStatus => {
  if (
    strength.status === 'blocked' ||
    nutrition.status === 'blocked' ||
    safety.status === 'blocked'
  ) {
    return 'blocked';
  }
  if (
    strength.status === 'needs_input' ||
    nutrition.status === 'needs_input' ||
    safety.status === 'needs_input'
  ) {
    return 'needs_input';
  }
  if (
    strength.status === 'modify' ||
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
  const strength = summarizeStrength(input.strength);
  const nutrition = summarizeNutrition(input.nutrition);
  const safety = summarizeSafety(input.safety);
  const status = finalStatus(strength, nutrition, safety);
  const issues: CombinedProposalIssue[] = [];
  const pendingActions: CombinedProposalPendingAction[] = [];

  if (strength.status === 'needs_input') {
    issues.push({
      code: 'COMBINED_STRENGTH_PROPOSAL_INPUT_REQUIRED',
      severity: 'input_required',
      domain: 'strength',
      message: 'A valid deterministic next-workout proposal could not be generated.',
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
        message: 'The Strength proposal requires deterministic modification or review.',
      });
    }
  }

  if (nutrition.status === 'needs_input') {
    issues.push({
      code: 'COMBINED_NUTRITION_PROPOSAL_INPUT_REQUIRED',
      severity: 'input_required',
      domain: 'nutrition',
      message: 'A valid deterministic nutrition target proposal could not be generated.',
    });
  } else if (nutrition.status === 'blocked') {
    issues.push({
      code: 'COMBINED_NUTRITION_PROPOSAL_BLOCKED',
      severity: 'hard_block',
      domain: 'nutrition',
      message: 'The Nutrition target proposal failed its deterministic guardrail.',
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
      message: 'The Strength proposal must respect the deterministic recovery load ceiling.',
    });
  }

  const strengthAvailable =
    strength.status === 'ready' || strength.status === 'modify';
  const strengthRequiresSafetyAdjustment =
    strengthAvailable && safety.recommendedLoadMultiplier < 1;
  if (strengthRequiresSafetyAdjustment) {
    pendingActions.push('apply_safety_load_ceiling');
  }

  return {
    policyVersion: COMBINED_COACH_PROPOSAL_POLICY_VERSION,
    status,
    strength,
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
