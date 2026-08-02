import type {
  NutritionCoachContext,
  NutritionCoachWeightContext,
} from '../context/nutrition-context-builder.js';

export const NUTRITION_WEIGHT_TREND_POLICY_VERSION =
  'nutrition-weight-trend-v1' as const;
export const NUTRITION_WEIGHT_TREND_MINIMUM_DAYS = 3;
export const NUTRITION_WEIGHT_TREND_MINIMUM_SPAN_DAYS = 7;
export const NUTRITION_WEIGHT_TREND_MAXIMUM_ABSOLUTE_KG_PER_WEEK = 10;

export type NutritionWeightTrendDailyPoint = {
  date: string;
  weightKg: number;
  measurementCount: number;
};

export type NutritionWeightTrendMetrics = {
  policyVersion: typeof NUTRITION_WEIGHT_TREND_POLICY_VERSION;
  status:
    | 'available'
    | 'insufficient_data'
    | 'unsupported_unit'
    | 'implausible_trend';
  inputMeasurementCount: number;
  supportedMeasurementCount: number;
  ignoredMeasurementCount: number;
  unsupportedUnits: string[];
  dailyPointCount: number;
  spanDays: number;
  slopeKgPerWeek: number | null;
  firstDailyWeightKg: number | null;
  lastDailyWeightKg: number | null;
  dailyPoints: NutritionWeightTrendDailyPoint[];
};

const DAY_MS = 86_400_000;

const round = (value: number, decimals = 3): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const median = (values: number[]): number => {
  const sorted = [...values].sort((left, right) => left - right);
  const midpoint = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[midpoint - 1] ?? 0) + (sorted[midpoint] ?? 0)) / 2
    : (sorted[midpoint] ?? 0);
};

const convertToKg = (
  measurement: NutritionCoachWeightContext,
): { weightKg: number; unit: string } | null => {
  const unit = measurement.unit.trim().toLowerCase();
  if (unit === 'kg' || unit === 'kilogram' || unit === 'kilograms') {
    return { weightKg: measurement.value, unit };
  }
  if (
    unit === 'lb' ||
    unit === 'lbs' ||
    unit === 'pound' ||
    unit === 'pounds'
  ) {
    return { weightKg: measurement.value * 0.45359237, unit };
  }
  return null;
};

const calculateSlopePerDay = (
  points: Array<{ offsetDays: number; weightKg: number }>,
): number => {
  const meanX =
    points.reduce((sum, point) => sum + point.offsetDays, 0) / points.length;
  const meanY =
    points.reduce((sum, point) => sum + point.weightKg, 0) / points.length;
  const numerator = points.reduce(
    (sum, point) => sum + (point.offsetDays - meanX) * (point.weightKg - meanY),
    0,
  );
  const denominator = points.reduce(
    (sum, point) => sum + (point.offsetDays - meanX) ** 2,
    0,
  );
  return denominator === 0 ? 0 : numerator / denominator;
};

export const calculateNutritionWeightTrend = (
  context: NutritionCoachContext,
): NutritionWeightTrendMetrics => {
  const measurements = context.weightHistory ?? [];
  const grouped = new Map<string, number[]>();
  const unsupportedUnits = new Set<string>();
  let supportedMeasurementCount = 0;
  let ignoredMeasurementCount = 0;

  for (const measurement of measurements) {
    const converted = convertToKg(measurement);
    if (!converted) {
      unsupportedUnits.add(measurement.unit.trim() || 'unknown');
      ignoredMeasurementCount += 1;
      continue;
    }

    const measuredAt = new Date(measurement.measuredAt);
    if (
      !Number.isFinite(measuredAt.getTime()) ||
      !Number.isFinite(converted.weightKg) ||
      converted.weightKg < 20 ||
      converted.weightKg > 500
    ) {
      ignoredMeasurementCount += 1;
      continue;
    }

    supportedMeasurementCount += 1;
    const date = measuredAt.toISOString().slice(0, 10);
    const values = grouped.get(date) ?? [];
    values.push(converted.weightKg);
    grouped.set(date, values);
  }

  const dailyPoints = [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, values]) => ({
      date,
      weightKg: round(median(values)),
      measurementCount: values.length,
    }));
  const firstPoint = dailyPoints[0] ?? null;
  const lastPoint = dailyPoints[dailyPoints.length - 1] ?? null;
  const spanDays =
    firstPoint && lastPoint
      ? Math.round(
          (new Date(`${lastPoint.date}T00:00:00.000Z`).getTime() -
            new Date(`${firstPoint.date}T00:00:00.000Z`).getTime()) /
            DAY_MS,
        )
      : 0;
  const base = {
    policyVersion: NUTRITION_WEIGHT_TREND_POLICY_VERSION,
    inputMeasurementCount: measurements.length,
    supportedMeasurementCount,
    ignoredMeasurementCount,
    unsupportedUnits: [...unsupportedUnits].sort(),
    dailyPointCount: dailyPoints.length,
    spanDays,
    firstDailyWeightKg: firstPoint?.weightKg ?? null,
    lastDailyWeightKg: lastPoint?.weightKg ?? null,
    dailyPoints,
  };

  if (supportedMeasurementCount === 0 && measurements.length > 0) {
    return {
      ...base,
      status: 'unsupported_unit',
      slopeKgPerWeek: null,
    };
  }

  if (
    dailyPoints.length < NUTRITION_WEIGHT_TREND_MINIMUM_DAYS ||
    spanDays < NUTRITION_WEIGHT_TREND_MINIMUM_SPAN_DAYS
  ) {
    return {
      ...base,
      status: 'insufficient_data',
      slopeKgPerWeek: null,
    };
  }

  const firstTime = new Date(`${dailyPoints[0]!.date}T00:00:00.000Z`).getTime();
  const regressionPoints = dailyPoints.map((point) => ({
    offsetDays:
      (new Date(`${point.date}T00:00:00.000Z`).getTime() - firstTime) / DAY_MS,
    weightKg: point.weightKg,
  }));
  const slopeKgPerWeek = round(calculateSlopePerDay(regressionPoints) * 7);

  if (
    Math.abs(slopeKgPerWeek) >
    NUTRITION_WEIGHT_TREND_MAXIMUM_ABSOLUTE_KG_PER_WEEK
  ) {
    return {
      ...base,
      status: 'implausible_trend',
      slopeKgPerWeek: null,
    };
  }

  return {
    ...base,
    status: 'available',
    slopeKgPerWeek,
  };
};
