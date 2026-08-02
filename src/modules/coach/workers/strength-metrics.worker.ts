export const STRENGTH_METRICS_POLICY_VERSION = 'strength-metrics-v2';
export const ESTIMATED_ONE_REP_MAX_FORMULA = 'epley-low-rep-v1';
export const ESTIMATED_ONE_REP_MAX_MAX_REPS = 12;

const VALID_RPE_VALUES = new Set([6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]);

export type StrengthMetricSet = {
  exerciseId: string;
  weight: number;
  reps: number;
  completed: boolean;
  actualRpe?: number | null;
};

export type ExerciseStrengthMetrics = {
  exerciseId: string;
  completedSets: number;
  totalReps: number;
  tonnage: number;
  maxEstimatedOneRepMax: number | null;
  averageActualRpe: number | null;
};

export type StrengthMetrics = {
  policyVersion: typeof STRENGTH_METRICS_POLICY_VERSION;
  estimatedOneRepMaxFormula: typeof ESTIMATED_ONE_REP_MAX_FORMULA;
  estimatedOneRepMaxMaxReps: typeof ESTIMATED_ONE_REP_MAX_MAX_REPS;
  completedSets: number;
  totalReps: number;
  totalTonnage: number;
  averageActualRpe: number | null;
  byExercise: ExerciseStrengthMetrics[];
};

const round = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const assertFiniteNonnegative = (value: number, field: string): void => {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${field} must be a finite nonnegative number`);
  }
};

const assertValidActualRpe = (value: number): void => {
  if (!Number.isFinite(value) || !VALID_RPE_VALUES.has(value)) {
    throw new Error('actualRpe must be between 6 and 10 in 0.5 increments');
  }
};

export const calculateEstimatedOneRepMax = (
  weight: number,
  reps: number,
): number | null => {
  assertFiniteNonnegative(weight, 'weight');
  assertFiniteNonnegative(reps, 'reps');

  if (!Number.isInteger(reps)) {
    throw new Error('reps must be an integer');
  }
  if (weight === 0 || reps === 0 || reps > ESTIMATED_ONE_REP_MAX_MAX_REPS) {
    return null;
  }
  if (reps === 1) {
    return round(weight);
  }

  return round(weight * (1 + reps / 30));
};

export const calculateVolumeChangePercent = (
  previousTonnage: number,
  currentTonnage: number,
): number | null => {
  assertFiniteNonnegative(previousTonnage, 'previousTonnage');
  assertFiniteNonnegative(currentTonnage, 'currentTonnage');

  if (previousTonnage === 0) {
    return null;
  }

  return round(((currentTonnage - previousTonnage) / previousTonnage) * 100);
};

export const calculateStrengthMetrics = (
  sets: readonly StrengthMetricSet[],
): StrengthMetrics => {
  const exerciseMetrics = new Map<
    string,
    {
      completedSets: number;
      totalReps: number;
      tonnage: number;
      estimatedOneRepMaxValues: number[];
      actualRpeValues: number[];
    }
  >();
  const allActualRpeValues: number[] = [];
  let completedSets = 0;
  let totalReps = 0;
  let totalTonnage = 0;

  for (const set of sets) {
    assertFiniteNonnegative(set.weight, 'weight');
    assertFiniteNonnegative(set.reps, 'reps');
    if (!Number.isInteger(set.reps)) {
      throw new Error('reps must be an integer');
    }
    if (!set.exerciseId.trim()) {
      throw new Error('exerciseId is required');
    }
    if (set.actualRpe !== undefined && set.actualRpe !== null) {
      assertValidActualRpe(set.actualRpe);
    }
    if (!set.completed) {
      continue;
    }

    const tonnage = set.weight * set.reps;
    const estimatedOneRepMax = calculateEstimatedOneRepMax(
      set.weight,
      set.reps,
    );
    const current = exerciseMetrics.get(set.exerciseId) ?? {
      completedSets: 0,
      totalReps: 0,
      tonnage: 0,
      estimatedOneRepMaxValues: [],
      actualRpeValues: [],
    };

    current.completedSets += 1;
    current.totalReps += set.reps;
    current.tonnage += tonnage;
    if (estimatedOneRepMax !== null) {
      current.estimatedOneRepMaxValues.push(estimatedOneRepMax);
    }
    if (set.actualRpe !== undefined && set.actualRpe !== null) {
      current.actualRpeValues.push(set.actualRpe);
      allActualRpeValues.push(set.actualRpe);
    }
    exerciseMetrics.set(set.exerciseId, current);

    completedSets += 1;
    totalReps += set.reps;
    totalTonnage += tonnage;
  }

  const byExercise = [...exerciseMetrics.entries()]
    .map(([exerciseId, metrics]): ExerciseStrengthMetrics => ({
      exerciseId,
      completedSets: metrics.completedSets,
      totalReps: metrics.totalReps,
      tonnage: round(metrics.tonnage),
      maxEstimatedOneRepMax:
        metrics.estimatedOneRepMaxValues.length > 0
          ? Math.max(...metrics.estimatedOneRepMaxValues)
          : null,
      averageActualRpe:
        metrics.actualRpeValues.length > 0
          ? round(
              metrics.actualRpeValues.reduce((sum, value) => sum + value, 0) /
                metrics.actualRpeValues.length,
            )
          : null,
    }))
    .sort((left, right) => left.exerciseId.localeCompare(right.exerciseId));

  return {
    policyVersion: STRENGTH_METRICS_POLICY_VERSION,
    estimatedOneRepMaxFormula: ESTIMATED_ONE_REP_MAX_FORMULA,
    estimatedOneRepMaxMaxReps: ESTIMATED_ONE_REP_MAX_MAX_REPS,
    completedSets,
    totalReps,
    totalTonnage: round(totalTonnage),
    averageActualRpe:
      allActualRpeValues.length > 0
        ? round(
            allActualRpeValues.reduce((sum, value) => sum + value, 0) /
              allActualRpeValues.length,
          )
        : null,
    byExercise,
  };
};
