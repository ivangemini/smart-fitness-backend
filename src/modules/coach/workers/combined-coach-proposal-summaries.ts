import type { CoachRunWithAgents } from '../../../repositories/index.js';
import type {
  CombinedNutritionProposalSummary,
  CombinedNutritionTargets,
  CombinedProposalStatus,
  CombinedSafetyProposalSummary,
  CombinedStrengthProposalSet,
  CombinedStrengthProposalSummary,
} from './combined-coach-proposal.contract.js';
import { readCombinedSafetyRestrictions } from './combined-safety-restriction-parser.js';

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

export const summarizeCombinedStrength = (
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
        throw new Error(
          `Invalid combined proposal field: strength.sets.${index}`,
        );
      }
      const sourceSetId = readString(
        value.sourceSetId,
        `strength.sets.${index}.sourceSetId`,
      );
      if (sourceSetIds.has(sourceSetId)) {
        throw new Error(
          'Combined strength proposal contains duplicate sourceSetId',
        );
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
    throw new Error(
      'Combined strength proposal terminal status is inconsistent',
    );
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

export const summarizeCombinedNutrition = (
  child: CoachRunWithAgents,
): CombinedNutritionProposalSummary => {
  const result = assertChild(
    child,
    'nutrition',
    'nutrition_target_proposal',
  );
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
    throw new Error(
      'Combined nutrition proposal terminal status is inconsistent',
    );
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

export const summarizeCombinedSafety = (
  child: CoachRunWithAgents,
): CombinedSafetyProposalSummary => {
  const result = assertChild(
    child,
    'safety_recovery',
    'safety_recovery_review',
  );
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
  const restrictions = readCombinedSafetyRestrictions(readiness.restrictions);
  return {
    runId: child.run.id,
    status,
    recommendedLoadMultiplier: multiplier,
    restrictions,
    restrictionCount: restrictions.length,
    issueCount: readiness.issues.length,
  };
};
