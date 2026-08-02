import type { NutritionCoachContext } from '../context/nutrition-context-builder.js';

export const NUTRITION_MATH_POLICY_VERSION = 'nutrition-math-v1';

export type NutritionTotals = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

export type NutritionDailyMetrics = {
  date: string;
  entryCount: number;
  tracked: boolean;
  totals: NutritionTotals;
  targetDelta: NutritionTotals | null;
  caloriesWithinTenPercent: boolean | null;
};

export type NutritionMathMetrics = {
  policyVersion: typeof NUTRITION_MATH_POLICY_VERSION;
  contextSchemaVersion: number;
  period: NutritionCoachContext['period'];
  dataCompleteness: {
    entryCount: number;
    trackedDays: number;
    missingDays: number;
    coveragePercent: number;
    status: 'insufficient' | 'partial' | 'complete';
  };
  totals: NutritionTotals;
  averages: {
    perCalendarDay: NutritionTotals;
    perTrackedDay: NutritionTotals | null;
  };
  targetComparison: {
    target: NutritionTotals;
    averageCalendarDayDelta: NutritionTotals;
    averageTrackedDayDelta: NutritionTotals | null;
    daysWithinCaloriesTenPercent: number;
    trackedDayAdherencePercent: number | null;
  } | null;
  proteinPerKg: {
    weightKg: number;
    averageCalendarDay: number;
    averageTrackedDay: number | null;
  } | null;
  days: NutritionDailyMetrics[];
};

const emptyTotals = (): NutritionTotals => ({
  calories: 0,
  protein: 0,
  carbs: 0,
  fats: 0,
});

const round = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const addTotals = (
  left: NutritionTotals,
  right: NutritionTotals,
): NutritionTotals => ({
  calories: left.calories + right.calories,
  protein: left.protein + right.protein,
  carbs: left.carbs + right.carbs,
  fats: left.fats + right.fats,
});

const divideTotals = (
  totals: NutritionTotals,
  divisor: number,
): NutritionTotals => ({
  calories: divisor > 0 ? round(totals.calories / divisor) : 0,
  protein: divisor > 0 ? round(totals.protein / divisor) : 0,
  carbs: divisor > 0 ? round(totals.carbs / divisor) : 0,
  fats: divisor > 0 ? round(totals.fats / divisor) : 0,
});

const subtractTotals = (
  left: NutritionTotals,
  right: NutritionTotals,
): NutritionTotals => ({
  calories: round(left.calories - right.calories),
  protein: round(left.protein - right.protein),
  carbs: round(left.carbs - right.carbs),
  fats: round(left.fats - right.fats),
});

const enumerateDates = (startDate: string, dayCount: number): string[] => {
  const start = new Date(`${startDate}T00:00:00.000Z`);
  return Array.from({ length: dayCount }, (_, index) =>
    new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10),
  );
};

const toWeightKg = (
  weight: NutritionCoachContext['latestWeight'],
): number | null => {
  if (!weight || !Number.isFinite(weight.value) || weight.value <= 0) {
    return null;
  }
  const unit = weight.unit.trim().toLowerCase();
  if (unit === 'kg' || unit === 'kilogram' || unit === 'kilograms') {
    return weight.value;
  }
  if (
    unit === 'lb' ||
    unit === 'lbs' ||
    unit === 'pound' ||
    unit === 'pounds'
  ) {
    return weight.value * 0.45359237;
  }
  return null;
};

const completenessStatus = (
  trackedDays: number,
  dayCount: number,
): 'insufficient' | 'partial' | 'complete' => {
  if (trackedDays === dayCount) {
    return 'complete';
  }
  if (trackedDays < Math.min(3, dayCount)) {
    return 'insufficient';
  }
  return 'partial';
};

export const calculateNutritionMetrics = (
  context: NutritionCoachContext,
): NutritionMathMetrics => {
  const dayCount = context.period.lookbackDays;
  if (!Number.isInteger(dayCount) || dayCount < 1 || dayCount > 31) {
    throw new Error('Nutrition context lookbackDays must be between 1 and 31');
  }

  const entriesByDate = new Map<string, NutritionCoachContext['entries']>();
  for (const entry of context.entries) {
    const entries = entriesByDate.get(entry.date) ?? [];
    entries.push(entry);
    entriesByDate.set(entry.date, entries);
  }

  const target: NutritionTotals | null = context.target
    ? {
        calories: context.target.calories,
        protein: context.target.protein,
        carbs: context.target.carbs,
        fats: context.target.fats,
      }
    : null;

  const days = enumerateDates(context.period.startDate, dayCount).map(
    (date): NutritionDailyMetrics => {
      const entries = entriesByDate.get(date) ?? [];
      const totals = entries.reduce<NutritionTotals>(
        (sum, entry) =>
          addTotals(sum, {
            calories: entry.calories,
            protein: entry.protein,
            carbs: entry.carbs,
            fats: entry.fats,
          }),
        emptyTotals(),
      );
      const tracked = entries.length > 0;
      const caloriesTolerance = target ? target.calories * 0.1 : null;

      return {
        date,
        entryCount: entries.length,
        tracked,
        totals,
        targetDelta: target ? subtractTotals(totals, target) : null,
        caloriesWithinTenPercent:
          target && tracked && caloriesTolerance !== null
            ? Math.abs(totals.calories - target.calories) <= caloriesTolerance
            : target && !tracked
              ? false
              : null,
      };
    },
  );

  const totals = days.reduce<NutritionTotals>(
    (sum, day) => addTotals(sum, day.totals),
    emptyTotals(),
  );
  const trackedDays = days.filter((day) => day.tracked);
  const perCalendarDay = divideTotals(totals, dayCount);
  const perTrackedDay =
    trackedDays.length > 0 ? divideTotals(totals, trackedDays.length) : null;
  const daysWithinCaloriesTenPercent = days.filter(
    (day) => day.caloriesWithinTenPercent === true,
  ).length;
  const weightKg = toWeightKg(context.latestWeight);

  return {
    policyVersion: NUTRITION_MATH_POLICY_VERSION,
    contextSchemaVersion: context.schemaVersion,
    period: context.period,
    dataCompleteness: {
      entryCount: context.entries.length,
      trackedDays: trackedDays.length,
      missingDays: dayCount - trackedDays.length,
      coveragePercent: round((trackedDays.length / dayCount) * 100),
      status: completenessStatus(trackedDays.length, dayCount),
    },
    totals: {
      calories: round(totals.calories),
      protein: round(totals.protein),
      carbs: round(totals.carbs),
      fats: round(totals.fats),
    },
    averages: {
      perCalendarDay,
      perTrackedDay,
    },
    targetComparison: target
      ? {
          target,
          averageCalendarDayDelta: subtractTotals(perCalendarDay, target),
          averageTrackedDayDelta: perTrackedDay
            ? subtractTotals(perTrackedDay, target)
            : null,
          daysWithinCaloriesTenPercent,
          trackedDayAdherencePercent:
            trackedDays.length > 0
              ? round((daysWithinCaloriesTenPercent / trackedDays.length) * 100)
              : null,
        }
      : null,
    proteinPerKg: weightKg
      ? {
          weightKg: round(weightKg),
          averageCalendarDay: round(perCalendarDay.protein / weightKg),
          averageTrackedDay: perTrackedDay
            ? round(perTrackedDay.protein / weightKg)
            : null,
        }
      : null,
    days,
  };
};
