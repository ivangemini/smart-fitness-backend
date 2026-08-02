import type {
  RecoveryCheckInRow,
  UserLimitationRow,
} from '../../../schema/fitness/index.js';

export const SAFETY_RECOVERY_CONTEXT_SCHEMA_VERSION = 1 as const;
export const DEFAULT_SAFETY_RECOVERY_LOOKBACK_DAYS = 14;
export const MAX_SAFETY_RECOVERY_LOOKBACK_DAYS = 31;
export const MAX_RECOVERY_CHECK_INS = 31;

export type SafetyRecoveryContextReader = {
  listActiveLimitations(userId: string): Promise<UserLimitationRow[]>;
  listRecentCheckIns(
    userId: string,
    since: Date,
    limit: number,
  ): Promise<RecoveryCheckInRow[]>;
};

export type SafetyRecoveryLimitationContext = {
  id: string;
  kind: UserLimitationRow['kind'];
  bodyRegion: string;
  side: UserLimitationRow['side'];
  severity: UserLimitationRow['severity'];
  trainingImpact: UserLimitationRow['trainingImpact'];
  movementPatterns: string[];
  onsetDate: string | null;
  updatedAt: string;
  notesPresent: boolean;
};

export type SafetyRecoveryCheckInContext = {
  id: string;
  recordedAt: string;
  sleepDurationHours: number | null;
  sleepQuality: number | null;
  fatigue: number | null;
  soreness: number | null;
  stress: number | null;
  painInterference: number | null;
  readiness: number | null;
  notesPresent: boolean;
};

export type SafetyRecoveryContext = {
  schemaVersion: typeof SAFETY_RECOVERY_CONTEXT_SCHEMA_VERSION;
  generatedAt: string;
  userId: string;
  period: {
    lookbackDays: number;
    startInclusive: string;
    endInclusive: string;
  };
  summary: {
    activeLimitationCount: number;
    pauseTrainingCount: number;
    avoidMovementCount: number;
    reduceLoadCount: number;
    recoveryCheckInCount: number;
    latestCheckInAt: string | null;
  };
  limitations: SafetyRecoveryLimitationContext[];
  recoveryCheckIns: SafetyRecoveryCheckInContext[];
};

const toDateOnly = (value: Date | null): string | null =>
  value ? value.toISOString().slice(0, 10) : null;

const safeLookbackDays = (value: number | undefined): number => {
  if (value === undefined) return DEFAULT_SAFETY_RECOVERY_LOOKBACK_DAYS;
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_SAFETY_RECOVERY_LOOKBACK_DAYS
  ) {
    throw new Error(
      `Safety/recovery lookbackDays must be an integer from 1 to ${MAX_SAFETY_RECOVERY_LOOKBACK_DAYS}`,
    );
  }
  return value;
};

export const buildSafetyRecoveryContext = async (
  reader: SafetyRecoveryContextReader,
  input: {
    userId: string;
    lookbackDays?: number;
  },
  generatedAt = new Date(),
): Promise<SafetyRecoveryContext> => {
  const lookbackDays = safeLookbackDays(input.lookbackDays);
  const startInclusive = new Date(generatedAt);
  startInclusive.setUTCDate(startInclusive.getUTCDate() - lookbackDays);

  const [limitationRows, checkInRows] = await Promise.all([
    reader.listActiveLimitations(input.userId),
    reader.listRecentCheckIns(
      input.userId,
      startInclusive,
      Math.min(MAX_RECOVERY_CHECK_INS, lookbackDays * 2),
    ),
  ]);

  const limitations = limitationRows
    .map<SafetyRecoveryLimitationContext>((row) => ({
      id: row.id,
      kind: row.kind,
      bodyRegion: row.bodyRegion,
      side: row.side,
      severity: row.severity,
      trainingImpact: row.trainingImpact,
      movementPatterns: [...new Set(row.movementPatterns)].sort(),
      onsetDate: toDateOnly(row.onsetDate),
      updatedAt: row.updatedAt.toISOString(),
      notesPresent: Boolean(row.notes?.trim()),
    }))
    .sort((left, right) => left.id.localeCompare(right.id));

  const recoveryCheckIns = checkInRows
    .map<SafetyRecoveryCheckInContext>((row) => ({
      id: row.id,
      recordedAt: row.recordedAt.toISOString(),
      sleepDurationHours: row.sleepDurationHours,
      sleepQuality: row.sleepQuality,
      fatigue: row.fatigue,
      soreness: row.soreness,
      stress: row.stress,
      painInterference: row.painInterference,
      readiness: row.readiness,
      notesPresent: Boolean(row.notes?.trim()),
    }))
    .sort((left, right) => right.recordedAt.localeCompare(left.recordedAt));

  return {
    schemaVersion: SAFETY_RECOVERY_CONTEXT_SCHEMA_VERSION,
    generatedAt: generatedAt.toISOString(),
    userId: input.userId,
    period: {
      lookbackDays,
      startInclusive: startInclusive.toISOString(),
      endInclusive: generatedAt.toISOString(),
    },
    summary: {
      activeLimitationCount: limitations.length,
      pauseTrainingCount: limitations.filter(
        (item) => item.trainingImpact === 'pause_training',
      ).length,
      avoidMovementCount: limitations.filter(
        (item) => item.trainingImpact === 'avoid_movement',
      ).length,
      reduceLoadCount: limitations.filter(
        (item) => item.trainingImpact === 'reduce_load',
      ).length,
      recoveryCheckInCount: recoveryCheckIns.length,
      latestCheckInAt: recoveryCheckIns[0]?.recordedAt ?? null,
    },
    limitations,
    recoveryCheckIns,
  };
};
