import { AppError } from '../../lib/errors.js';
import type {
  CoachRunWithAgents,
  RepositoryLayer,
  StrengthContextSetRecord,
} from '../../repositories/index.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import {
  buildCoachApplicationProvenance,
  type CoachApplicationProvenance,
} from './application-provenance.js';

type SourceSetSnapshot = {
  id: string;
  exerciseId: string;
  exerciseName: string;
  exerciseOrder: number;
  setOrder: number;
  weight: number;
  reps: number;
  completed: boolean;
  actualRpe: number | null;
};

type SourceSessionSnapshot = {
  id: string;
  revision?: number;
  sets: SourceSetSnapshot[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readString = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 200) {
    throw new AppError(
      409,
      'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
      `Combined Strength source is missing ${field}`,
    );
  }
  return value.trim();
};

const readInteger = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new AppError(
      409,
      'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
      `Combined Strength source has invalid ${field}`,
    );
  }
  return value;
};

const readNumber = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new AppError(
      409,
      'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
      `Combined Strength source has invalid ${field}`,
    );
  }
  return value;
};

const readNullableRpe = (value: unknown): number | null => {
  if (value === null) return null;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 6 ||
    value > 10
  ) {
    throw new AppError(
      409,
      'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
      'Combined Strength source has invalid actualRpe',
    );
  }
  return value;
};

const parseSet = (value: unknown): SourceSetSnapshot => {
  if (!isRecord(value) || typeof value.completed !== 'boolean') {
    throw new AppError(
      409,
      'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
      'Combined Strength source set is invalid',
    );
  }
  return {
    id: readString(value.id, 'set id'),
    exerciseId: readString(value.exerciseId, 'exercise id'),
    exerciseName: readString(value.exerciseName, 'exercise name'),
    exerciseOrder: readInteger(value.exerciseOrder, 'exercise order'),
    setOrder: readInteger(value.setOrder, 'set order'),
    weight: readNumber(value.weight, 'weight'),
    reps: readInteger(value.reps, 'reps'),
    completed: value.completed,
    actualRpe: readNullableRpe(value.actualRpe),
  };
};

const readSourceSnapshot = (
  strength: CoachRunWithAgents,
  sourceSessionId: string,
): SourceSessionSnapshot => {
  const snapshot = strength.run.contextSnapshot;
  if (!isRecord(snapshot) || !Array.isArray(snapshot.sessions)) {
    throw new AppError(
      409,
      'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
      'Combined Strength source context is unavailable',
    );
  }
  if (snapshot.sessions.length < 1 || snapshot.sessions.length > 20) {
    throw new AppError(
      409,
      'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
      'Combined Strength source session collection is invalid',
    );
  }
  const session = snapshot.sessions.find(
    (value) => isRecord(value) && value.id === sourceSessionId,
  );
  if (!isRecord(session) || !Array.isArray(session.sets)) {
    throw new AppError(
      409,
      'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
      'Combined Strength source session snapshot is unavailable',
    );
  }
  if (session.sets.length < 1 || session.sets.length > 100) {
    throw new AppError(
      409,
      'COACH_COMBINED_STRENGTH_SOURCE_INVALID',
      'Combined Strength source set collection is invalid',
    );
  }
  return {
    id: sourceSessionId,
    ...(session.revision === undefined
      ? {}
      : { revision: readInteger(session.revision, 'session revision') }),
    sets: session.sets.map(parseSet),
  };
};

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
  source: SourceSessionSnapshot,
  currentSets: StrengthContextSetRecord[],
): boolean => {
  const expected = source.sets
    .filter((set) => set.completed)
    .sort(
      (left, right) =>
        left.exerciseOrder - right.exerciseOrder ||
        left.setOrder - right.setOrder ||
        left.id.localeCompare(right.id),
    );
  const current = currentSets
    .filter((set) => set.completed)
    .sort(
      (left, right) =>
        left.exerciseOrder - right.exerciseOrder ||
        left.setOrder - right.setOrder ||
        left.id.localeCompare(right.id),
    );
  return (
    current.length === expected.length &&
    current.every((set, index) => {
      const original = expected[index];
      return (
        original !== undefined &&
        set.id === original.id &&
        set.exerciseId === original.exerciseId &&
        set.exerciseName === original.exerciseName &&
        set.weight === original.weight &&
        set.reps === original.reps &&
        set.actualRpe === original.actualRpe
      );
    })
  );
};

export const resolveCurrentCombinedStrengthSourceRevision = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  strength: CoachRunWithAgents;
  sourceSessionId: string;
}): Promise<number> => {
  const source = readSourceSnapshot(input.strength, input.sourceSessionId);
  const currentSession =
    await input.repositories.strengthContext.getCompletedSessionById(
      input.userId,
      source.id,
    );
  if (!currentSession) {
    throw new AppError(
      409,
      'COACH_SOURCE_SESSION_UNAVAILABLE',
      'The Combined Strength source workout session is no longer available',
    );
  }
  const currentRevision = toSafeRevision(currentSession.revision);
  if (source.revision !== undefined && source.revision !== currentRevision) {
    throw new AppError(
      409,
      'COACH_SOURCE_SESSION_STALE',
      'The Combined Strength source workout session changed after proposal generation',
      { proposalRevision: source.revision, currentRevision },
    );
  }
  if (source.revision === undefined) {
    const currentSets =
      await input.repositories.strengthContext.listSetsForSessions(
        input.userId,
        [source.id],
      );
    if (!sourceSetsMatch(source, currentSets)) {
      throw new AppError(
        409,
        'COACH_SOURCE_SESSION_STALE',
        'The Combined Strength source workout session changed after legacy proposal generation',
        { currentRevision },
      );
    }
  }
  return currentRevision;
};

export const readRecoveredCombinedStrengthSourceRevision = (
  operation: SyncOperationRow,
  strength: CoachRunWithAgents,
  sourceSessionId: string,
): number | undefined => {
  if (
    isRecord(operation.payload) &&
    isRecord(operation.payload.coachMetadata)
  ) {
    const value = operation.payload.coachMetadata.sourceSessionRevision;
    if (
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0
    ) {
      return value;
    }
  }
  return readSourceSnapshot(strength, sourceSessionId).revision;
};

export const buildCombinedStrengthApplicationProvenance = (input: {
  sourceSessionId: string;
  sourceSessionRevision: number;
  templateId: string;
  appliedRevision: number;
}): CoachApplicationProvenance =>
  buildCoachApplicationProvenance({
    sources: [
      {
        entityType: 'workout_session',
        entityId: input.sourceSessionId,
        revision: input.sourceSessionRevision,
      },
    ],
    appliedEntity: {
      entityType: 'workout_template',
      entityId: input.templateId,
      revision: input.appliedRevision,
    },
  });
