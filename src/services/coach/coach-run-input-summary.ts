import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';

export const COACH_RUN_INPUT_SUMMARY_SCHEMA_VERSION = 1 as const;

export type CoachInputDomain =
  | 'nutrition'
  | 'strength'
  | 'safety_recovery';

export type NutritionInputCoverage = {
  domain: 'nutrition';
  available: boolean;
  lookbackDays: number | null;
  foodEntryCount: number;
  loggedDayCount: number;
  weightEntryCount: number;
  hasLatestWeight: boolean;
  hasActiveTarget: boolean;
  hasFitnessProfile: boolean;
};

export type StrengthInputCoverage = {
  domain: 'strength';
  available: boolean;
  requestedSpecificSession: boolean;
  requestedHistoryLimit: number | null;
  sessionCount: number;
  completedSetCount: number;
  distinctExerciseCount: number;
  setsWithActualRpeCount: number;
  hasLatestWeight: boolean;
};

export type SafetyRecoveryInputCoverage = {
  domain: 'safety_recovery';
  available: boolean;
  lookbackDays: number | null;
  activeLimitationCount: number;
  pauseTrainingCount: number;
  avoidMovementCount: number;
  reduceLoadCount: number;
  recoveryCheckInCount: number;
  limitationNotesPresentCount: number;
  checkInNotesPresentCount: number;
};

export type CoachInputCoverage =
  | NutritionInputCoverage
  | StrengthInputCoverage
  | SafetyRecoveryInputCoverage;

export type CoachRunInputSummary = {
  schemaVersion: typeof COACH_RUN_INPUT_SUMMARY_SCHEMA_VERSION;
  sources: CoachInputCoverage[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const safeCount = (value: unknown): number =>
  typeof value === 'number' &&
  Number.isSafeInteger(value) &&
  value >= 0 &&
  value <= 100_000
    ? value
    : 0;

const safeBoundedPositiveInteger = (
  value: unknown,
  maximum: number,
): number | null =>
  typeof value === 'number' &&
  Number.isSafeInteger(value) &&
  value >= 1 &&
  value <= maximum
    ? value
    : null;

const unavailableNutrition = (): NutritionInputCoverage => ({
  domain: 'nutrition',
  available: false,
  lookbackDays: null,
  foodEntryCount: 0,
  loggedDayCount: 0,
  weightEntryCount: 0,
  hasLatestWeight: false,
  hasActiveTarget: false,
  hasFitnessProfile: false,
});

const unavailableStrength = (): StrengthInputCoverage => ({
  domain: 'strength',
  available: false,
  requestedSpecificSession: false,
  requestedHistoryLimit: null,
  sessionCount: 0,
  completedSetCount: 0,
  distinctExerciseCount: 0,
  setsWithActualRpeCount: 0,
  hasLatestWeight: false,
});

const unavailableSafety = (): SafetyRecoveryInputCoverage => ({
  domain: 'safety_recovery',
  available: false,
  lookbackDays: null,
  activeLimitationCount: 0,
  pauseTrainingCount: 0,
  avoidMovementCount: 0,
  reduceLoadCount: 0,
  recoveryCheckInCount: 0,
  limitationNotesPresentCount: 0,
  checkInNotesPresentCount: 0,
});

export const summarizeNutritionInputs = (
  context: unknown,
): NutritionInputCoverage => {
  if (!isRecord(context) || context.schemaVersion !== 2) {
    return unavailableNutrition();
  }
  const period = isRecord(context.period) ? context.period : {};
  const entries = Array.isArray(context.entries) ? context.entries : [];
  const loggedDays = new Set(
    entries
      .map((entry) =>
        isRecord(entry) && typeof entry.date === 'string'
          ? entry.date.slice(0, 10)
          : null,
      )
      .filter((value): value is string => Boolean(value)),
  );
  const weightHistory = Array.isArray(context.weightHistory)
    ? context.weightHistory
    : [];
  return {
    domain: 'nutrition',
    available: true,
    lookbackDays: safeBoundedPositiveInteger(period.lookbackDays, 31),
    foodEntryCount: Math.min(entries.length, 100_000),
    loggedDayCount: Math.min(loggedDays.size, 31),
    weightEntryCount: Math.min(weightHistory.length, 100_000),
    hasLatestWeight: isRecord(context.latestWeight),
    hasActiveTarget: isRecord(context.target),
    hasFitnessProfile: isRecord(context.fitnessProfile),
  };
};

export const summarizeStrengthInputs = (
  context: unknown,
): StrengthInputCoverage => {
  if (!isRecord(context) || context.schemaVersion !== 1) {
    return unavailableStrength();
  }
  const history = isRecord(context.history) ? context.history : {};
  const sessions = Array.isArray(context.sessions) ? context.sessions : [];
  const sets = sessions.flatMap((session) =>
    isRecord(session) && Array.isArray(session.sets) ? session.sets : [],
  );
  const completedSets = sets.filter(
    (set) => isRecord(set) && set.completed === true,
  );
  const setsWithActualRpeCount = completedSets.filter(
    (set) =>
      isRecord(set) &&
      typeof set.actualRpe === 'number' &&
      Number.isFinite(set.actualRpe),
  ).length;
  return {
    domain: 'strength',
    available: true,
    requestedSpecificSession:
      typeof context.requestedSessionId === 'string' &&
      Boolean(context.requestedSessionId.trim()),
    requestedHistoryLimit: safeBoundedPositiveInteger(
      history.requestedLimit,
      20,
    ),
    sessionCount: safeCount(history.sessionCount),
    completedSetCount: safeCount(history.completedSetCount),
    distinctExerciseCount: safeCount(history.distinctExerciseCount),
    setsWithActualRpeCount: Math.min(setsWithActualRpeCount, 100_000),
    hasLatestWeight: isRecord(context.latestWeight),
  };
};

export const summarizeSafetyRecoveryInputs = (
  context: unknown,
): SafetyRecoveryInputCoverage => {
  if (!isRecord(context) || context.schemaVersion !== 1) {
    return unavailableSafety();
  }
  const period = isRecord(context.period) ? context.period : {};
  const summary = isRecord(context.summary) ? context.summary : {};
  const limitations = Array.isArray(context.limitations)
    ? context.limitations
    : [];
  const checkIns = Array.isArray(context.recoveryCheckIns)
    ? context.recoveryCheckIns
    : [];
  return {
    domain: 'safety_recovery',
    available: true,
    lookbackDays: safeBoundedPositiveInteger(period.lookbackDays, 31),
    activeLimitationCount: safeCount(summary.activeLimitationCount),
    pauseTrainingCount: safeCount(summary.pauseTrainingCount),
    avoidMovementCount: safeCount(summary.avoidMovementCount),
    reduceLoadCount: safeCount(summary.reduceLoadCount),
    recoveryCheckInCount: safeCount(summary.recoveryCheckInCount),
    limitationNotesPresentCount: limitations.filter(
      (item) => isRecord(item) && item.notesPresent === true,
    ).length,
    checkInNotesPresentCount: checkIns.filter(
      (item) => isRecord(item) && item.notesPresent === true,
    ).length,
  };
};

const summarizeStandalone = (
  runWithAgents: CoachRunWithAgents,
): CoachInputCoverage[] => {
  if (runWithAgents.run.domain === 'nutrition') {
    return [summarizeNutritionInputs(runWithAgents.run.contextSnapshot)];
  }
  if (runWithAgents.run.domain === 'strength') {
    return [summarizeStrengthInputs(runWithAgents.run.contextSnapshot)];
  }
  if (runWithAgents.run.domain === 'safety_recovery') {
    return [summarizeSafetyRecoveryInputs(runWithAgents.run.contextSnapshot)];
  }
  return [];
};

const readCombinedChildIds = (
  runWithAgents: CoachRunWithAgents,
): Partial<Record<CoachInputDomain, string>> => {
  const result = runWithAgents.run.result;
  if (!isRecord(result) || !isRecord(result.childRunIds)) return {};
  const ids: Partial<Record<CoachInputDomain, string>> = {};
  if (typeof result.childRunIds.nutrition === 'string') {
    ids.nutrition = result.childRunIds.nutrition;
  }
  if (typeof result.childRunIds.strength === 'string') {
    ids.strength = result.childRunIds.strength;
  }
  if (typeof result.childRunIds.safety === 'string') {
    ids.safety_recovery = result.childRunIds.safety;
  }
  return ids;
};

export const buildCoachRunInputSummary = async (input: {
  repositories: RepositoryLayer;
  userId: string;
  runWithAgents: CoachRunWithAgents;
}): Promise<CoachRunInputSummary> => {
  if (input.runWithAgents.run.domain !== 'combined') {
    return {
      schemaVersion: COACH_RUN_INPUT_SUMMARY_SCHEMA_VERSION,
      sources: summarizeStandalone(input.runWithAgents),
    };
  }

  const childIds = readCombinedChildIds(input.runWithAgents);
  const childRuns = await Promise.all([
    childIds.strength
      ? input.repositories.coachRuns.getWithAgents(
          childIds.strength,
          input.userId,
        )
      : Promise.resolve(null),
    childIds.nutrition
      ? input.repositories.coachRuns.getWithAgents(
          childIds.nutrition,
          input.userId,
        )
      : Promise.resolve(null),
    childIds.safety_recovery
      ? input.repositories.coachRuns.getWithAgents(
          childIds.safety_recovery,
          input.userId,
        )
      : Promise.resolve(null),
  ]);
  const [strength, nutrition, safety] = childRuns;
  return {
    schemaVersion: COACH_RUN_INPUT_SUMMARY_SCHEMA_VERSION,
    sources: [
      strength
        ? summarizeStrengthInputs(strength.run.contextSnapshot)
        : unavailableStrength(),
      nutrition
        ? summarizeNutritionInputs(nutrition.run.contextSnapshot)
        : unavailableNutrition(),
      safety
        ? summarizeSafetyRecoveryInputs(safety.run.contextSnapshot)
        : unavailableSafety(),
    ],
  };
};
