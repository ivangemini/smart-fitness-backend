import { AppError } from '../../lib/errors.js';
import type {
  CombinedCoachProposalReview,
  CombinedEffectiveStrengthSet,
  CombinedStrengthProposalSet,
} from '../../modules/coach/workers/combined-coach-proposal.worker.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';

type TemplateStrategy = 'deload' | 'maintain' | 'progress';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toSafeRevision = (value: bigint): number => {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new AppError(
      500,
      'COACH_INVALID_TEMPLATE_REVISION',
      'Workout template revision cannot be represented safely',
    );
  }
  return revision;
};

const resolveStrategy = (
  effectiveSets: CombinedEffectiveStrengthSet[],
  proposedSets: CombinedStrengthProposalSet[],
): TemplateStrategy => {
  if (effectiveSets.some((set) => set.safetyAdjusted)) return 'deload';
  const adjustments = new Set(proposedSets.map((set) => set.adjustment));
  if (adjustments.has('increase') && !adjustments.has('decrease')) {
    return 'progress';
  }
  if (adjustments.has('decrease') && !adjustments.has('increase')) {
    return 'deload';
  }
  return 'maintain';
};

const buildPrescription = (review: CombinedCoachProposalReview) => {
  const proposed = new Map(
    review.strength.sets.map((set) => [set.sourceSetId, set]),
  );
  return review.effectiveStrength.sets.map((set) => {
    const source = proposed.get(set.sourceSetId);
    if (!source) {
      throw new AppError(
        409,
        'COACH_COMBINED_CONTRACT_INVALID',
        'Effective Strength set is missing its proposed source set',
      );
    }
    return {
      sourceSetId: set.sourceSetId,
      exerciseId: set.exerciseId,
      exerciseName: set.exerciseName,
      weight: set.effectiveWeight,
      reps: set.reps,
      targetRpe: set.targetRpe,
      adjustment: set.safetyAdjusted
        ? ('decrease' as const)
        : source.adjustment,
    };
  });
};

export const buildCombinedEffectiveStrengthTemplatePayload = (input: {
  parentRunId: string;
  templateId: string;
  review: CombinedCoachProposalReview;
  sourceSessionRevision: number;
  deviceId: string;
  timestamp: Date;
}) => {
  const sourceSessionId = input.review.effectiveStrength.sourceSessionId;
  if (!sourceSessionId) {
    throw new AppError(
      409,
      'COACH_COMBINED_EFFECTIVE_STRENGTH_UNAVAILABLE',
      'Effective Strength source session is unavailable',
    );
  }
  const exerciseMap = new Map<
    string,
    { id: string; name: string; isCustom: false; createdAt: string }
  >();
  for (const set of input.review.effectiveStrength.sets) {
    if (!exerciseMap.has(set.exerciseId)) {
      exerciseMap.set(set.exerciseId, {
        id: set.exerciseId,
        name: set.exerciseName,
        isCustom: false,
        createdAt: input.timestamp.toISOString(),
      });
    }
  }
  const strategy = resolveStrategy(
    input.review.effectiveStrength.sets,
    input.review.strength.sets,
  );
  return {
    schemaVersion: 1 as const,
    id: input.templateId,
    title: `Combined Strength · ${strategy}`,
    description: `Confirmed deterministic Strength plan with a ${Math.round(
      input.review.effectiveStrength.loadMultiplier * 100,
    )}% Safety load ceiling.`,
    duration: 'Duration not set',
    exercises: [...exerciseMap.values()],
    prescription: buildPrescription(input.review),
    coachMetadata: {
      schemaVersion: 1 as const,
      runId: input.parentRunId,
      sourceSessionId,
      sourceSessionRevision: input.sourceSessionRevision,
      strategy,
      confirmedAt: input.timestamp.toISOString(),
    },
    isCustom: true,
    createdAt: input.timestamp.toISOString(),
    updatedAt: input.timestamp.toISOString(),
    deviceId: input.deviceId,
  };
};

export const combinedEffectiveStrengthRecoveredOperationMatches = (input: {
  operation: SyncOperationRow;
  templateId: string;
  parentRunId: string;
  review: CombinedCoachProposalReview;
}): boolean => {
  const { operation } = input;
  if (
    operation.status !== 'applied' ||
    operation.operationType !== 'upsert' ||
    operation.entityType !== 'workouts' ||
    operation.entityId !== input.templateId ||
    operation.baseRevision === null ||
    toSafeRevision(operation.baseRevision) !== 0 ||
    !isRecord(operation.payload) ||
    !isRecord(operation.payload.coachMetadata) ||
    operation.payload.coachMetadata.runId !== input.parentRunId ||
    operation.payload.coachMetadata.sourceSessionId !==
      input.review.effectiveStrength.sourceSessionId ||
    !Array.isArray(operation.payload.prescription)
  ) {
    return false;
  }
  const expected = buildPrescription(input.review);
  return (
    operation.payload.prescription.length === expected.length &&
    operation.payload.prescription.every((value, index) => {
      const set = expected[index];
      return (
        isRecord(value) &&
        set !== undefined &&
        value.sourceSetId === set.sourceSetId &&
        value.exerciseId === set.exerciseId &&
        value.exerciseName === set.exerciseName &&
        value.weight === set.weight &&
        value.reps === set.reps &&
        value.targetRpe === set.targetRpe &&
        value.adjustment === set.adjustment
      );
    })
  );
};
