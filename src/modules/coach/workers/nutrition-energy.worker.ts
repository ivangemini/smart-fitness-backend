import type { NutritionCoachContext } from '../context/nutrition-context-builder.js';
import type { NutritionAgentReadiness } from './nutrition-agent-readiness.worker.js';

export const NUTRITION_ENERGY_POLICY_VERSION = 'nutrition-energy-v1';
export const NUTRITION_BMR_FORMULA_VERSION = 'mifflin-st-jeor-v1';
export const ENERGY_DENSITY_KCAL_PER_KG = 7_700;

const ACTIVITY_FACTORS = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  very_high: 1.9,
} as const;

const POLICY = {
  maximumLossDeltaKcal: 750,
  maximumLossDeltaPercent: 0.25,
  maximumGainDeltaKcal: 500,
  maximumGainDeltaPercent: 0.15,
  permissibleTargetToleranceKcal: 100,
  proteinGramsPerKg: {
    fat_loss: { min: 1.8, max: 2.4 },
    default: { min: 1.6, max: 2.2 },
  },
  fatGramsPerKg: { min: 0.6, max: 1 },
} as const;

type SupportedGoal = 'maintain' | 'fat_loss' | 'muscle_gain' | 'recomposition';
type SupportedCalculationSex = 'male' | 'female';
type SupportedActivityLevel = keyof typeof ACTIVITY_FACTORS;

export type NutritionEnergyMetrics = {
  policyVersion: typeof NUTRITION_ENERGY_POLICY_VERSION;
  formulaVersion: typeof NUTRITION_BMR_FORMULA_VERSION;
  inputs: {
    ageYears: number;
    weightKg: number;
    heightCm: number;
    calculationSex: SupportedCalculationSex;
    activityLevel: SupportedActivityLevel;
    goal: SupportedGoal;
    requestedWeeklyWeightChangeKg: number;
  };
  bmrCalories: number;
  activityFactor: number;
  tdeeCalories: number;
  requestedDailyEnergyDeltaKcal: number;
  appliedDailyEnergyDeltaKcal: number;
  deltaWasClamped: boolean;
  goalAdjustedCalories: number;
  permissibleCalories: {
    min: number;
    max: number;
  };
  proteinGrams: {
    min: number;
    max: number;
  };
  fatGrams: {
    min: number;
    max: number;
  };
};

const round = (value: number, decimals = 0): number => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const convertWeightToKg = (value: number, unit: string): number => {
  const normalized = unit.trim().toLowerCase();
  if (normalized === 'kg') return value;
  if (normalized === 'lb' || normalized === 'lbs') return value * 0.45359237;
  throw new Error(`Unsupported nutrition weight unit: ${unit}`);
};

const calculateBmr = (input: {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  calculationSex: SupportedCalculationSex;
}): number => {
  const sexConstant = input.calculationSex === 'male' ? 5 : -161;
  return (
    10 * input.weightKg +
    6.25 * input.heightCm -
    5 * input.ageYears +
    sexConstant
  );
};

const getAppliedEnergyDelta = (
  goal: SupportedGoal,
  requestedDelta: number,
  tdeeCalories: number,
): number => {
  if (goal === 'maintain' || goal === 'recomposition') return 0;

  if (goal === 'fat_loss') {
    const maximumMagnitude = Math.min(
      POLICY.maximumLossDeltaKcal,
      tdeeCalories * POLICY.maximumLossDeltaPercent,
    );
    return clamp(requestedDelta, -maximumMagnitude, 0);
  }

  const maximumMagnitude = Math.min(
    POLICY.maximumGainDeltaKcal,
    tdeeCalories * POLICY.maximumGainDeltaPercent,
  );
  return clamp(requestedDelta, 0, maximumMagnitude);
};

export const calculateNutritionEnergyMetrics = (
  context: NutritionCoachContext,
  readiness: Extract<NutritionAgentReadiness, { status: 'ready' }>,
): NutritionEnergyMetrics => {
  const profile = context.fitnessProfile;
  const latestWeight = context.latestWeight;
  if (!profile || !latestWeight) {
    throw new Error(
      'Nutrition energy metrics require a ready profile and latest weight',
    );
  }

  const calculationSex = profile.calculationSex as SupportedCalculationSex;
  const activityLevel = profile.activityLevel as SupportedActivityLevel;
  const goal = profile.goal as SupportedGoal;
  const heightCm = profile.heightCm;
  if (
    (calculationSex !== 'male' && calculationSex !== 'female') ||
    !(activityLevel in ACTIVITY_FACTORS) ||
    !['maintain', 'fat_loss', 'muscle_gain', 'recomposition'].includes(goal) ||
    heightCm === null
  ) {
    throw new Error(
      'Nutrition energy metrics received context that was not readiness-approved',
    );
  }

  const weightKg = convertWeightToKg(latestWeight.value, latestWeight.unit);
  const requestedWeeklyWeightChangeKg =
    goal === 'fat_loss' || goal === 'muscle_gain'
      ? (profile.targetWeeklyWeightChangeKg ?? 0)
      : 0;
  const requestedDailyEnergyDeltaKcal =
    (requestedWeeklyWeightChangeKg * ENERGY_DENSITY_KCAL_PER_KG) / 7;
  const bmrCaloriesRaw = calculateBmr({
    weightKg,
    heightCm,
    ageYears: readiness.ageYears,
    calculationSex,
  });
  const activityFactor = ACTIVITY_FACTORS[activityLevel];
  const tdeeCaloriesRaw = bmrCaloriesRaw * activityFactor;
  const appliedDailyEnergyDeltaKcal = getAppliedEnergyDelta(
    goal,
    requestedDailyEnergyDeltaKcal,
    tdeeCaloriesRaw,
  );
  const goalAdjustedCaloriesRaw = tdeeCaloriesRaw + appliedDailyEnergyDeltaKcal;
  const proteinPolicy =
    goal === 'fat_loss'
      ? POLICY.proteinGramsPerKg.fat_loss
      : POLICY.proteinGramsPerKg.default;

  return {
    policyVersion: NUTRITION_ENERGY_POLICY_VERSION,
    formulaVersion: NUTRITION_BMR_FORMULA_VERSION,
    inputs: {
      ageYears: readiness.ageYears,
      weightKg: round(weightKg, 3),
      heightCm: round(heightCm, 2),
      calculationSex,
      activityLevel,
      goal,
      requestedWeeklyWeightChangeKg: round(requestedWeeklyWeightChangeKg, 3),
    },
    bmrCalories: round(bmrCaloriesRaw),
    activityFactor,
    tdeeCalories: round(tdeeCaloriesRaw),
    requestedDailyEnergyDeltaKcal: round(requestedDailyEnergyDeltaKcal),
    appliedDailyEnergyDeltaKcal: round(appliedDailyEnergyDeltaKcal),
    deltaWasClamped:
      Math.abs(requestedDailyEnergyDeltaKcal - appliedDailyEnergyDeltaKcal) >
      0.5,
    goalAdjustedCalories: round(goalAdjustedCaloriesRaw),
    permissibleCalories: {
      min: Math.max(
        1,
        round(goalAdjustedCaloriesRaw - POLICY.permissibleTargetToleranceKcal),
      ),
      max: round(
        goalAdjustedCaloriesRaw + POLICY.permissibleTargetToleranceKcal,
      ),
    },
    proteinGrams: {
      min: round(weightKg * proteinPolicy.min),
      max: round(weightKg * proteinPolicy.max),
    },
    fatGrams: {
      min: round(weightKg * POLICY.fatGramsPerKg.min),
      max: round(weightKg * POLICY.fatGramsPerKg.max),
    },
  };
};
