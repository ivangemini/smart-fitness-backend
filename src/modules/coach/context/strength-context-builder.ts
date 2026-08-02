import { AppError } from '../../../lib/errors.js';
import type {
  StrengthContextRepository,
  StrengthContextSessionRecord,
  StrengthContextSetRecord,
} from '../../../repositories/index.js';

export const STRENGTH_CONTEXT_SCHEMA_VERSION = 1 as const;
export const DEFAULT_STRENGTH_HISTORY_LIMIT = 8;

export type StrengthCoachSetContext = {
  id: string;
  exerciseId: string;
  exerciseName: string;
  exerciseOrder: number;
  setOrder: number;
  weight: number;
  reps: number;
  completed: boolean;
  targetRpe: number | null;
  actualRpe: number | null;
};

export type StrengthCoachSessionContext = {
  id: string;
  revision: number;
  workoutId: string | null;
  workoutTitle: string | null;
  startedAt: string;
  finishedAt: string;
  durationMinutes: number;
  notes: string | null;
  sets: StrengthCoachSetContext[];
};

export type StrengthCoachContext = {
  schemaVersion: typeof STRENGTH_CONTEXT_SCHEMA_VERSION;
  generatedAt: string;
  userId: string;
  requestedSessionId: string | null;
  primarySessionId: string | null;
  latestWeight: {
    value: number;
    unit: string;
    measuredAt: string;
  } | null;
  history: {
    requestedLimit: number;
    sessionCount: number;
    completedSetCount: number;
    distinctExerciseCount: number;
    earliestStartedAt: string | null;
    latestFinishedAt: string | null;
  };
  sessions: StrengthCoachSessionContext[];
};

export type BuildStrengthContextInput = {
  userId: string;
  requestedSessionId?: string;
  historyLimit?: number;
};

type StrengthContextReader = Pick<
  StrengthContextRepository,
  | 'getCompletedSessionById'
  | 'getLatestWeight'
  | 'listRecentCompletedSessions'
  | 'listSetsForSessions'
>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readSessionText = (
  sessionData: Record<string, unknown> | null,
  key: string,
): string | null => {
  if (!isRecord(sessionData)) {
    return null;
  }
  const value = sessionData[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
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

const normalizeHistoryLimit = (value: number | undefined): number => {
  if (value === undefined) {
    return DEFAULT_STRENGTH_HISTORY_LIMIT;
  }
  if (!Number.isInteger(value) || value < 1 || value > 20) {
    throw new AppError(
      400,
      'COACH_INVALID_HISTORY_LIMIT',
      'historyLimit must be an integer between 1 and 20',
    );
  }
  return value;
};

const mergeRequestedSession = (
  recent: StrengthContextSessionRecord[],
  requested: StrengthContextSessionRecord | null,
): StrengthContextSessionRecord[] => {
  if (!requested) {
    return recent;
  }
  return [
    requested,
    ...recent.filter((session) => session.id !== requested.id),
  ];
};

const mapSession = (
  session: StrengthContextSessionRecord,
  sets: StrengthContextSetRecord[],
): StrengthCoachSessionContext => {
  const finishedAt = session.endedAt ?? session.startedAt;
  const durationMinutes =
    session.durationMinutes ??
    Math.max(
      0,
      Math.floor((finishedAt.getTime() - session.startedAt.getTime()) / 60_000),
    );

  return {
    id: session.id,
    revision: toSafeRevision(session.revision),
    workoutId: readSessionText(session.sessionData, 'workoutId'),
    workoutTitle: readSessionText(session.sessionData, 'workoutTitle'),
    startedAt: session.startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMinutes,
    notes: session.notes,
    sets: sets
      .filter((set) => set.workoutSessionId === session.id)
      .sort(
        (left, right) =>
          left.exerciseOrder - right.exerciseOrder ||
          left.setOrder - right.setOrder ||
          left.id.localeCompare(right.id),
      )
      .map((set) => ({
        id: set.id,
        exerciseId: set.exerciseId,
        exerciseName: set.exerciseName,
        exerciseOrder: set.exerciseOrder,
        setOrder: set.setOrder,
        weight: set.weight,
        reps: set.reps,
        completed: set.completed,
        targetRpe: set.targetRpe,
        actualRpe: set.actualRpe,
      })),
  };
};

export const buildStrengthCoachContext = async (
  reader: StrengthContextReader,
  input: BuildStrengthContextInput,
  now = new Date(),
): Promise<StrengthCoachContext> => {
  const historyLimit = normalizeHistoryLimit(input.historyLimit);
  const [recentSessions, latestWeight, requestedSession] = await Promise.all([
    reader.listRecentCompletedSessions(input.userId, historyLimit),
    reader.getLatestWeight(input.userId),
    input.requestedSessionId
      ? reader.getCompletedSessionById(input.userId, input.requestedSessionId)
      : Promise.resolve(null),
  ]);

  if (input.requestedSessionId && !requestedSession) {
    throw new AppError(
      404,
      'COACH_WORKOUT_SESSION_NOT_FOUND',
      'Completed workout session was not found',
    );
  }

  const sessionRecords = mergeRequestedSession(
    recentSessions,
    requestedSession,
  );
  const sets = await reader.listSetsForSessions(
    input.userId,
    sessionRecords.map((session) => session.id),
  );
  const sessions = sessionRecords.map((session) => mapSession(session, sets));
  const completedSets = sessions
    .flatMap((session) => session.sets)
    .filter((set) => set.completed);
  const distinctExercises = new Set(completedSets.map((set) => set.exerciseId));
  const chronological = [...sessions].sort(
    (left, right) => Date.parse(left.startedAt) - Date.parse(right.startedAt),
  );

  return {
    schemaVersion: STRENGTH_CONTEXT_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    userId: input.userId,
    requestedSessionId: input.requestedSessionId ?? null,
    primarySessionId: input.requestedSessionId ?? sessions[0]?.id ?? null,
    latestWeight: latestWeight
      ? {
          value: latestWeight.value,
          unit: latestWeight.unit,
          measuredAt: latestWeight.measuredAt.toISOString(),
        }
      : null,
    history: {
      requestedLimit: historyLimit,
      sessionCount: sessions.length,
      completedSetCount: completedSets.length,
      distinctExerciseCount: distinctExercises.size,
      earliestStartedAt: chronological[0]?.startedAt ?? null,
      latestFinishedAt: chronological.at(-1)?.finishedAt ?? null,
    },
    sessions,
  };
};
