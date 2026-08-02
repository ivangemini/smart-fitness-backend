import { AppError } from '../../lib/errors.js';
import type { StrengthAgentContext } from '../../modules/coach/agents/index.js';
import type {
  RepositoryLayer,
  StrengthContextSetRecord,
} from '../../repositories/index.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import {
  buildCoachApplicationProvenance,
  type CoachApplicationProvenance,
} from './application-provenance.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toSafeRevision = (value: bigint): number => {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new AppError(
      500,
      'COACH_INVALID_SOURCE_REVISION',
      'Workout source revision cannot be represented safely',
    );
  }
  return revision;
};

const sourceSetsMatch = (
  context: StrengthAgentContext,
  sets: StrengthContextSetRecord[],
): boolean => {
  const current = sets
    .filter((set) => set.completed)
    .sort(
      (left, right) =>
        left.exerciseOrder - right.exerciseOrder ||
        left.setOrder - right.setOrder ||
        left.id.localeCompare(right.id),
    );
  return (
    current.length === context.sourceSession.sets.length &&
    current.every((set, index) => {
      const source = context.sourceSession.sets[index];
      return (
        source !== undefined &&
        set.id === source.id &&
        set.exerciseId === source.exerciseId &&
        set.exerciseName === source.exerciseName &&
        set.weight === source.weight &&
        set.reps === source.reps &&
        set.actualRpe === source.actualRpe
      );
    })
  );
};

export const resolveCurrentStrengthSourceRevision = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  context: StrengthAgentContext;
  proposalSourceSessionId: string;
}): Promise<number> => {
  if (input.proposalSourceSessionId !== input.context.sourceSession.id) {
    throw new AppError(
      409,
      'COACH_STRATEGY_CONTEXT_MISMATCH',
      'The Strength proposal source session is inconsistent',
    );
  }

  const session =
    await input.repositories.strengthContext.getCompletedSessionById(
      input.userId,
      input.context.sourceSession.id,
    );
  if (!session) {
    throw new AppError(
      409,
      'COACH_SOURCE_SESSION_UNAVAILABLE',
      'The source workout session is no longer available',
    );
  }
  const currentRevision = toSafeRevision(session.revision);
  const proposalRevision = input.context.sourceSession.revision;
  if (proposalRevision !== undefined && proposalRevision !== currentRevision) {
    throw new AppError(
      409,
      'COACH_SOURCE_SESSION_STALE',
      'The source workout session changed after this proposal was generated',
      { proposalRevision, currentRevision },
    );
  }

  if (proposalRevision === undefined) {
    const sets = await input.repositories.strengthContext.listSetsForSessions(
      input.userId,
      [session.id],
    );
    if (!sourceSetsMatch(input.context, sets)) {
      throw new AppError(
        409,
        'COACH_SOURCE_SESSION_STALE',
        'The source workout session changed after this legacy proposal was generated',
        { currentRevision },
      );
    }
  }

  return currentRevision;
};

export const readRecoveredStrengthSourceRevision = (
  operation: SyncOperationRow,
  context: StrengthAgentContext,
): number | undefined => {
  if (context.sourceSession.revision !== undefined) {
    return context.sourceSession.revision;
  }
  if (
    !isRecord(operation.payload) ||
    !isRecord(operation.payload.coachMetadata)
  ) {
    return undefined;
  }
  const value = operation.payload.coachMetadata.sourceSessionRevision;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
};

export const buildStrengthApplicationProvenance = (input: {
  context: StrengthAgentContext;
  sourceSessionRevision: number;
  templateId: string;
  appliedRevision: number;
}): CoachApplicationProvenance =>
  buildCoachApplicationProvenance({
    sources: [
      {
        entityType: 'workout_session',
        entityId: input.context.sourceSession.id,
        revision: input.sourceSessionRevision,
      },
    ],
    appliedEntity: {
      entityType: 'workout_template',
      entityId: input.templateId,
      revision: input.appliedRevision,
    },
  });
