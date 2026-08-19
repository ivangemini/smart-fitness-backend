import type {
  NutritionContextRepository,
  StrengthContextRepository,
} from '../../repositories/index.js';

export const GOAL_QUESTION_EVIDENCE_SCHEMA_VERSION = 1 as const;
export const GOAL_WEIGHT_LOOKBACK_DAYS = 42;
export const GOAL_TRAINING_LOOKBACK_DAYS = 7;
const MAX_RECENT_COMPLETED_SESSIONS = 100;
const DAY_MS = 86_400_000;

type GoalQuestionReaders = {
  profileAndWeight: Pick<
    NutritionContextRepository,
    'getFitnessProfile' | 'listWeightHistory',
  >;
  training: Pick<StrengthContextRepository, 'listRecentCompletedSessions'>;
};

export type CoachQuestionGoalEvidence = {
  schemaVersion: typeof GOAL_QUESTION_EVIDENCE_SCHEMA_VERSION;
  generatedAt: string;
  profile: null | {
    goal: string | null;
    trainingDaysPerWeek: number | null;
    targetWeightKg: number | null;
    targetWeeklyWeightChangeKg: number | null;
  };
  weightTrend: {
    lookbackDays: typeof GOAL_WEIGHT_LOOKBACK_DAYS;
    sampleCount: number;
    earliest: { value: number; unit: string; measuredAt: string } | null;
    latest: { value: number; unit: string; measuredAt: string } | null;
    delta: { value: number; unit: string } | null;
  };
  training: {
    lookbackDays: typeof GOAL_TRAINING_LOOKBACK_DAYS;
    completedSessionCount: number;
    activeDayCount: number;
    targetDaysPerWeek: number | null;
    readLimitReached: boolean;
  };
};

const round = (value: number, digits = 3) => {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const startOfUtcDay = (value: Date) =>
  Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());

const sessionTimestamp = (session: {
  startedAt: Date;
  endedAt: Date | null;
}) => (session.endedAt ?? session.startedAt).getTime();

export const buildGoalQuestionEvidence = async (
  readers: GoalQuestionReaders,
  userId: string,
  now = new Date(),
): Promise<CoachQuestionGoalEvidence> => {
  const endExclusive = new Date(now.getTime() + 1);
  const weightStartInclusive = new Date(
    now.getTime() - GOAL_WEIGHT_LOOKBACK_DAYS * DAY_MS,
  );
  const trainingStartTimestamp =
    startOfUtcDay(now) - (GOAL_TRAINING_LOOKBACK_DAYS - 1) * DAY_MS;

  const [profile, weightRows, recentSessions] = await Promise.all([
    readers.profileAndWeight.getFitnessProfile(userId),
    readers.profileAndWeight.listWeightHistory(
      userId,
      weightStartInclusive,
      endExclusive,
    ),
    readers.training.listRecentCompletedSessions(
      userId,
      MAX_RECENT_COMPLETED_SESSIONS,
    ),
  ]);

  const weights = [...weightRows].sort(
    (left, right) => left.measuredAt.getTime() - right.measuredAt.getTime(),
  );
  const earliestWeight = weights[0] ?? null;
  const latestWeight = weights.at(-1) ?? null;
  const weightDelta =
    earliestWeight && latestWeight && earliestWeight.unit === latestWeight.unit
      ? {
          value: round(latestWeight.value - earliestWeight.value),
          unit: latestWeight.unit,
        }
      : null;

  const trainingSessions = recentSessions.filter((session) => {
    const timestamp = sessionTimestamp(session);
    return timestamp >= trainingStartTimestamp && timestamp <= now.getTime();
  });
  const activeDays = new Set(
    trainingSessions.map((session) => {
      const date = new Date(sessionTimestamp(session));
      return `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}`;
    }),
  );
  const oldestFetchedSession = recentSessions.at(-1) ?? null;
  const readLimitReached =
    recentSessions.length === MAX_RECENT_COMPLETED_SESSIONS &&
    oldestFetchedSession !== null &&
    sessionTimestamp(oldestFetchedSession) >= trainingStartTimestamp;

  return {
    schemaVersion: GOAL_QUESTION_EVIDENCE_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    profile: profile
      ? {
          goal: profile.goal,
          trainingDaysPerWeek: profile.trainingDaysPerWeek,
          targetWeightKg: profile.targetWeightKg,
          targetWeeklyWeightChangeKg: profile.targetWeeklyWeightChangeKg,
        }
      : null,
    weightTrend: {
      lookbackDays: GOAL_WEIGHT_LOOKBACK_DAYS,
      sampleCount: weights.length,
      earliest: earliestWeight
        ? {
            value: earliestWeight.value,
            unit: earliestWeight.unit,
            measuredAt: earliestWeight.measuredAt.toISOString(),
          }
        : null,
      latest: latestWeight
        ? {
            value: latestWeight.value,
            unit: latestWeight.unit,
            measuredAt: latestWeight.measuredAt.toISOString(),
          }
        : null,
      delta: weightDelta,
    },
    training: {
      lookbackDays: GOAL_TRAINING_LOOKBACK_DAYS,
      completedSessionCount: trainingSessions.length,
      activeDayCount: activeDays.size,
      targetDaysPerWeek: profile?.trainingDaysPerWeek ?? null,
      readLimitReached,
    },
  };
};
