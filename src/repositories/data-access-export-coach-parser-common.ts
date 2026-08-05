import { ValidationRepositoryError } from '../lib/repository-errors.js';
import type {
  CoachExportIssue,
  CoachExportNutritionEnergy,
  CoachExportNutritionMetrics,
  CoachExportNutritionTotals,
  CoachExportSafetySummary,
  CoachExportStrengthMetrics,
} from '../privacy/data-access-export-coach-contract.js';

export const invalidCoachExportResult = (
  field: string,
): ValidationRepositoryError =>
  new ValidationRepositoryError('Malformed Coach export result', {
    field,
  });

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const readRecord = (
  value: unknown,
  field: string,
): Record<string, unknown> => {
  if (!isRecord(value)) throw invalidCoachExportResult(field);
  return value;
};

export const readString = (
  value: unknown,
  field: string,
  maximum = 1_000,
): string => {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.length > maximum
  ) {
    throw invalidCoachExportResult(field);
  }
  return value;
};

export const readNullableString = (
  value: unknown,
  field: string,
  maximum = 1_000,
): string | null =>
  value === null || value === undefined
    ? null
    : readString(value, field, maximum);

export const readBoolean = (value: unknown, field: string): boolean => {
  if (typeof value !== 'boolean') throw invalidCoachExportResult(field);
  return value;
};

export const readNumber = (
  value: unknown,
  field: string,
  minimum: number,
  maximum: number,
): number => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw invalidCoachExportResult(field);
  }
  return value;
};

export const readNullableNumber = (
  value: unknown,
  field: string,
  minimum: number,
  maximum: number,
): number | null =>
  value === null || value === undefined
    ? null
    : readNumber(value, field, minimum, maximum);

export const readInteger = (
  value: unknown,
  field: string,
  minimum: number,
  maximum: number,
): number => {
  const parsed = readNumber(value, field, minimum, maximum);
  if (!Number.isInteger(parsed)) throw invalidCoachExportResult(field);
  return parsed;
};

export const readEnum = <T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T => {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw invalidCoachExportResult(field);
  }
  return value as T;
};

export const readArray = (
  value: unknown,
  field: string,
  maximum: number,
): unknown[] => {
  if (!Array.isArray(value) || value.length > maximum) {
    throw invalidCoachExportResult(field);
  }
  return value;
};

export const readIsoDate = (value: unknown, field: string): string => {
  const parsed = readString(value, field, 64);
  const date = new Date(parsed);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== parsed) {
    throw invalidCoachExportResult(field);
  }
  return parsed;
};

export const parseNutritionTotals = (
  value: unknown,
  field: string,
): CoachExportNutritionTotals => {
  const record = readRecord(value, field);
  return {
    calories: readNumber(record.calories, `${field}.calories`, 0, 20_000),
    protein: readNumber(record.protein, `${field}.protein`, 0, 2_000),
    carbs: readNumber(record.carbs, `${field}.carbs`, 0, 4_000),
    fats: readNumber(record.fats, `${field}.fats`, 0, 1_000),
  };
};

export const parseStrengthMetrics = (
  value: unknown,
  field: string,
): CoachExportStrengthMetrics => {
  const metrics = readRecord(value, field);
  return {
    completedSets: readInteger(
      metrics.completedSets,
      `${field}.completedSets`,
      0,
      100_000,
    ),
    totalReps: readInteger(
      metrics.totalReps,
      `${field}.totalReps`,
      0,
      1_000_000,
    ),
    totalTonnage: readNumber(
      metrics.totalTonnage,
      `${field}.totalTonnage`,
      0,
      1_000_000_000,
    ),
    averageActualRpe: readNullableNumber(
      metrics.averageActualRpe,
      `${field}.averageActualRpe`,
      0,
      10,
    ),
  };
};

export const parseNutritionMetrics = (
  value: unknown,
  field: string,
  options: {
    targetAvailable: unknown;
    latestWeightAvailable: unknown;
    agentReadiness: unknown;
  },
): CoachExportNutritionMetrics => {
  const metrics = readRecord(value, field);
  const completeness = readRecord(
    metrics.dataCompleteness,
    `${field}.dataCompleteness`,
  );
  const averages = readRecord(metrics.averages, `${field}.averages`);
  const perTrackedDay =
    averages.perTrackedDay === null
      ? null
      : parseNutritionTotals(
          averages.perTrackedDay,
          `${field}.averages.perTrackedDay`,
        );
  const readinessRecord =
    options.agentReadiness === null || options.agentReadiness === undefined
      ? null
      : readRecord(options.agentReadiness, `${field}.agentReadiness`);
  const readiness = readinessRecord
    ? readEnum(readinessRecord.status, `${field}.agentReadiness.status`, [
        'ready',
        'needs_input',
        'blocked',
      ] as const)
    : null;

  return {
    trackedDays: readInteger(
      completeness.trackedDays,
      `${field}.dataCompleteness.trackedDays`,
      0,
      31,
    ),
    missingDays: readInteger(
      completeness.missingDays,
      `${field}.dataCompleteness.missingDays`,
      0,
      31,
    ),
    coveragePercent: readNumber(
      completeness.coveragePercent,
      `${field}.dataCompleteness.coveragePercent`,
      0,
      100,
    ),
    completenessStatus: readEnum(
      completeness.status,
      `${field}.dataCompleteness.status`,
      ['insufficient', 'partial', 'complete'] as const,
    ),
    averagePerCalendarDay: parseNutritionTotals(
      averages.perCalendarDay,
      `${field}.averages.perCalendarDay`,
    ),
    averagePerTrackedDay: perTrackedDay,
    targetAvailable: readBoolean(
      options.targetAvailable,
      `${field}.targetAvailable`,
    ),
    latestWeightAvailable: readBoolean(
      options.latestWeightAvailable,
      `${field}.latestWeightAvailable`,
    ),
    agentReadiness: readiness,
  };
};

export const parseNutritionEnergy = (
  value: unknown,
  field: string,
): CoachExportNutritionEnergy | null => {
  if (value === null || value === undefined) return null;
  const energy = readRecord(value, field);
  const permissible = readRecord(
    energy.permissibleCalories,
    `${field}.permissibleCalories`,
  );
  const protein = readRecord(energy.proteinGrams, `${field}.proteinGrams`);
  const fat = readRecord(energy.fatGrams, `${field}.fatGrams`);
  return {
    bmrCalories: readNumber(
      energy.bmrCalories,
      `${field}.bmrCalories`,
      1,
      20_000,
    ),
    tdeeCalories: readNumber(
      energy.tdeeCalories,
      `${field}.tdeeCalories`,
      1,
      30_000,
    ),
    goalAdjustedCalories: readNumber(
      energy.goalAdjustedCalories,
      `${field}.goalAdjustedCalories`,
      1,
      30_000,
    ),
    appliedDailyEnergyDeltaKcal: readNumber(
      energy.appliedDailyEnergyDeltaKcal,
      `${field}.appliedDailyEnergyDeltaKcal`,
      -5_000,
      5_000,
    ),
    deltaWasClamped: readBoolean(
      energy.deltaWasClamped,
      `${field}.deltaWasClamped`,
    ),
    permissibleCalories: {
      min: readNumber(
        permissible.min,
        `${field}.permissibleCalories.min`,
        1,
        30_000,
      ),
      max: readNumber(
        permissible.max,
        `${field}.permissibleCalories.max`,
        1,
        30_000,
      ),
    },
    proteinGrams: {
      min: readNumber(protein.min, `${field}.proteinGrams.min`, 0, 2_000),
      max: readNumber(protein.max, `${field}.proteinGrams.max`, 0, 2_000),
    },
    fatGrams: {
      min: readNumber(fat.min, `${field}.fatGrams.min`, 0, 1_000),
      max: readNumber(fat.max, `${field}.fatGrams.max`, 0, 1_000),
    },
  };
};

export const parseIssues = (
  value: unknown,
  field: string,
  maximum: number,
  defaultDomain: CoachExportIssue['domain'] = null,
): CoachExportIssue[] =>
  readArray(value, field, maximum).map((item, index) => {
    const issue = readRecord(item, `${field}.${index}`);
    const domain =
      issue.domain === undefined
        ? defaultDomain
        : readEnum(issue.domain, `${field}.${index}.domain`, [
            'strength',
            'nutrition',
            'safety_recovery',
          ] as const);
    return {
      code: readString(issue.code, `${field}.${index}.code`, 160),
      severity: readEnum(issue.severity, `${field}.${index}.severity`, [
        'input_required',
        'warning',
        'modify',
        'hard_block',
      ] as const),
      domain,
      message: readString(issue.message, `${field}.${index}.message`, 1_000),
    };
  });

export const parseSafetySummary = (
  value: unknown,
  field: string,
): CoachExportSafetySummary => {
  const readiness = readRecord(value, field);
  const status = readEnum(readiness.status, `${field}.status`, [
    'ready',
    'modify',
    'needs_input',
    'blocked',
  ] as const);
  const restrictions = readArray(
    readiness.restrictions,
    `${field}.restrictions`,
    250,
  ).map((item, index) => {
    const restriction = readRecord(item, `${field}.restrictions.${index}`);
    return {
      bodyRegion: readString(
        restriction.bodyRegion,
        `${field}.restrictions.${index}.bodyRegion`,
        160,
      ),
      side: readString(
        restriction.side,
        `${field}.restrictions.${index}.side`,
        80,
      ),
      severity: readString(
        restriction.severity,
        `${field}.restrictions.${index}.severity`,
        80,
      ),
      action: readEnum(
        restriction.action,
        `${field}.restrictions.${index}.action`,
        ['monitor', 'reduce_load', 'avoid_movement', 'pause_training'] as const,
      ),
      movementPatterns: readArray(
        restriction.movementPatterns,
        `${field}.restrictions.${index}.movementPatterns`,
        100,
      ).map((pattern, patternIndex) =>
        readString(
          pattern,
          `${field}.restrictions.${index}.movementPatterns.${patternIndex}`,
          160,
        ),
      ),
      maximumLoadMultiplier: readNumber(
        restriction.maximumLoadMultiplier,
        `${field}.restrictions.${index}.maximumLoadMultiplier`,
        0,
        1,
      ),
    };
  });

  return {
    status,
    latestCheckInAt:
      readiness.latestCheckInAt === null
        ? null
        : readIsoDate(readiness.latestCheckInAt, `${field}.latestCheckInAt`),
    latestCheckInAgeHours: readNullableNumber(
      readiness.latestCheckInAgeHours,
      `${field}.latestCheckInAgeHours`,
      0,
      100_000,
    ),
    signalCount: readInteger(
      readiness.signalCount,
      `${field}.signalCount`,
      0,
      100,
    ),
    recommendedLoadMultiplier: readNumber(
      readiness.recommendedLoadMultiplier,
      `${field}.recommendedLoadMultiplier`,
      0,
      1,
    ),
    restrictions,
    issues: parseIssues(
      readiness.issues,
      `${field}.issues`,
      500,
      'safety_recovery',
    ),
    requiresExplicitConfirmation: readBoolean(
      readiness.requiresExplicitConfirmation,
      `${field}.requiresExplicitConfirmation`,
    ),
  };
};
