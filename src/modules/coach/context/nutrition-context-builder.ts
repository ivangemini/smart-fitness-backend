import { AppError } from '../../../lib/errors.js';
import type {
  NutritionContextFoodEntryRecord,
  NutritionContextRepository,
  NutritionContextWeightRecord,
} from '../../../repositories/index.js';

export const NUTRITION_CONTEXT_SCHEMA_VERSION = 2 as const;
export const NUTRITION_WEIGHT_CONTEXT_SCHEMA_VERSION = 1 as const;
export const DEFAULT_NUTRITION_LOOKBACK_DAYS = 14;
export const NUTRITION_WEIGHT_TREND_LOOKBACK_DAYS = 42;

export type NutritionCoachEntryContext = {
  id: string;
  name: string;
  brandName: string | null;
  source: string;
  consumedAt: string;
  date: string;
  mealType: string;
  quantity: number;
  unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

export type NutritionCoachWeightContext = {
  value: number;
  unit: string;
  measuredAt: string;
};

export type NutritionCoachContext = {
  schemaVersion: typeof NUTRITION_CONTEXT_SCHEMA_VERSION;
  weightContextVersion?: typeof NUTRITION_WEIGHT_CONTEXT_SCHEMA_VERSION;
  generatedAt: string;
  userId: string;
  period: {
    lookbackDays: number;
    startDate: string;
    endDate: string;
    startInclusive: string;
    endExclusive: string;
  };
  weightPeriod?: {
    lookbackDays: typeof NUTRITION_WEIGHT_TREND_LOOKBACK_DAYS;
    startInclusive: string;
    endExclusive: string;
  };
  fitnessProfile: {
    id: string;
    revision: number;
    dateOfBirth: string | null;
    calculationSex: string | null;
    heightCm: number | null;
    goal: string | null;
    activityLevel: string | null;
    trainingExperience: string | null;
    trainingDaysPerWeek: number | null;
    targetWeightKg: number | null;
    targetWeeklyWeightChangeKg: number | null;
  } | null;
  target: {
    id: string;
    revision: number;
    effectiveFrom: string;
    effectiveTo: string | null;
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    fiber: number | null;
    waterMl: number | null;
  } | null;
  latestWeight: NutritionCoachWeightContext | null;
  weightHistory?: NutritionCoachWeightContext[];
  entries: NutritionCoachEntryContext[];
};

export type BuildNutritionContextInput = {
  userId: string;
  lookbackDays?: number;
};

type NutritionContextReader = Pick<
  NutritionContextRepository,
  | 'getActiveTarget'
  | 'getFitnessProfile'
  | 'getLatestWeight'
  | 'listFoodEntries'
  | 'listWeightHistory'
>;

const normalizeLookbackDays = (value: number | undefined): number => {
  if (value === undefined) {
    return DEFAULT_NUTRITION_LOOKBACK_DAYS;
  }
  if (!Number.isInteger(value) || value < 1 || value > 31) {
    throw new AppError(
      400,
      'COACH_INVALID_NUTRITION_LOOKBACK',
      'lookbackDays must be an integer between 1 and 31',
    );
  }
  return value;
};

const toSafeRevision = (
  value: bigint,
  entity: 'target' | 'fitness profile',
): number => {
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new AppError(
      500,
      'COACH_INVALID_CONTEXT_REVISION',
      `Nutrition ${entity} revision cannot be represented safely`,
    );
  }
  return revision;
};

const startOfUtcDay = (value: Date): Date =>
  new Date(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
  );

const addUtcDays = (value: Date, days: number): Date =>
  new Date(value.getTime() + days * 86_400_000);

const mapEntry = (
  entry: NutritionContextFoodEntryRecord,
): NutritionCoachEntryContext => ({
  id: entry.id,
  name: entry.name,
  brandName: entry.brandName,
  source: entry.source,
  consumedAt: entry.consumedAt.toISOString(),
  date: entry.consumedAt.toISOString().slice(0, 10),
  mealType: entry.mealType,
  quantity: entry.quantity,
  unit: entry.unit,
  calories: entry.calories,
  protein: entry.proteinGrams,
  carbs: entry.carbsGrams,
  fats: entry.fatGrams,
});

const mapWeight = (
  entry: NutritionContextWeightRecord,
): NutritionCoachWeightContext => ({
  value: entry.value,
  unit: entry.unit,
  measuredAt: entry.measuredAt.toISOString(),
});

export const buildNutritionCoachContext = async (
  reader: NutritionContextReader,
  input: BuildNutritionContextInput,
  now = new Date(),
): Promise<NutritionCoachContext> => {
  const lookbackDays = normalizeLookbackDays(input.lookbackDays);
  const endDateStart = startOfUtcDay(now);
  const endExclusive = addUtcDays(endDateStart, 1);
  const startInclusive = addUtcDays(endExclusive, -lookbackDays);
  const weightStartInclusive = addUtcDays(
    endExclusive,
    -NUTRITION_WEIGHT_TREND_LOOKBACK_DAYS,
  );
  const activeAt = new Date(endExclusive.getTime() - 1);
  const weightHistoryPromise =
    reader.listWeightHistory?.(
      input.userId,
      weightStartInclusive,
      endExclusive,
    ) ?? Promise.resolve([]);

  const [entries, target, latestWeight, fitnessProfile, weightEntries] =
    await Promise.all([
      reader.listFoodEntries(input.userId, startInclusive, endExclusive),
      reader.getActiveTarget(input.userId, activeAt),
      reader.getLatestWeight(input.userId, activeAt),
      reader.getFitnessProfile(input.userId),
      weightHistoryPromise,
    ]);

  return {
    schemaVersion: NUTRITION_CONTEXT_SCHEMA_VERSION,
    weightContextVersion: NUTRITION_WEIGHT_CONTEXT_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    userId: input.userId,
    period: {
      lookbackDays,
      startDate: startInclusive.toISOString().slice(0, 10),
      endDate: endDateStart.toISOString().slice(0, 10),
      startInclusive: startInclusive.toISOString(),
      endExclusive: endExclusive.toISOString(),
    },
    weightPeriod: {
      lookbackDays: NUTRITION_WEIGHT_TREND_LOOKBACK_DAYS,
      startInclusive: weightStartInclusive.toISOString(),
      endExclusive: endExclusive.toISOString(),
    },
    fitnessProfile: fitnessProfile
      ? {
          id: fitnessProfile.id,
          revision: toSafeRevision(fitnessProfile.revision, 'fitness profile'),
          dateOfBirth:
            fitnessProfile.dateOfBirth?.toISOString().slice(0, 10) ?? null,
          calculationSex: fitnessProfile.calculationSex,
          heightCm: fitnessProfile.heightCm,
          goal: fitnessProfile.goal,
          activityLevel: fitnessProfile.activityLevel,
          trainingExperience: fitnessProfile.trainingExperience,
          trainingDaysPerWeek: fitnessProfile.trainingDaysPerWeek,
          targetWeightKg: fitnessProfile.targetWeightKg,
          targetWeeklyWeightChangeKg: fitnessProfile.targetWeeklyWeightChangeKg,
        }
      : null,
    target: target
      ? {
          id: target.id,
          revision: toSafeRevision(target.revision, 'target'),
          effectiveFrom: target.effectiveFrom.toISOString(),
          effectiveTo: target.effectiveTo?.toISOString() ?? null,
          calories: target.calories,
          protein: target.proteinGrams,
          carbs: target.carbsGrams,
          fats: target.fatGrams,
          fiber: target.fiberGrams,
          waterMl: target.waterMl,
        }
      : null,
    latestWeight: latestWeight ? mapWeight(latestWeight) : null,
    weightHistory: weightEntries.map(mapWeight),
    entries: entries.map(mapEntry),
  };
};
