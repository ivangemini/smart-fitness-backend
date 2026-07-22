import { describe, expect, it } from 'vitest';

import type { NutritionCoachContext } from '../context/nutrition-context-builder.js';
import type { NutritionAgentReadiness } from './nutrition-agent-readiness.worker.js';
import {
  calculateNutritionEnergyMetrics,
  ENERGY_DENSITY_KCAL_PER_KG,
  NUTRITION_BMR_FORMULA_VERSION,
  NUTRITION_ENERGY_POLICY_VERSION,
} from './nutrition-energy.worker.js';

const context: NutritionCoachContext = {
  schemaVersion: 2,
  generatedAt: '2026-07-23T12:00:00.000Z',
  userId: '11111111-1111-4111-8111-111111111111',
  period: {
    lookbackDays: 14,
    startDate: '2026-07-10',
    endDate: '2026-07-23',
    startInclusive: '2026-07-10T00:00:00.000Z',
    endExclusive: '2026-07-24T00:00:00.000Z',
  },
  fitnessProfile: {
    id: '22222222-2222-4222-8222-222222222222',
    revision: 4,
    dateOfBirth: '2000-05-12',
    calculationSex: 'male',
    heightCm: 175,
    goal: 'fat_loss',
    activityLevel: 'moderate',
    trainingExperience: 'intermediate',
    trainingDaysPerWeek: 4,
    targetWeightKg: 68,
    targetWeeklyWeightChangeKg: -0.4,
  },
  target: null,
  latestWeight: {
    value: 70,
    unit: 'kg',
    measuredAt: '2026-07-22T08:00:00.000Z',
  },
  entries: [],
};

const readiness: Extract<NutritionAgentReadiness, { status: 'ready' }> = {
  policyVersion: 'nutrition-agent-readiness-v1',
  status: 'ready',
  ageYears: 26,
  profileRevision: 4,
  trackedDays: 10,
};

describe('nutrition energy worker', () => {
  it('calculates Mifflin-St Jeor BMR, TDEE and an explicit fat-loss delta', () => {
    const result = calculateNutritionEnergyMetrics(context, readiness);

    expect(result).toEqual({
      policyVersion: NUTRITION_ENERGY_POLICY_VERSION,
      formulaVersion: NUTRITION_BMR_FORMULA_VERSION,
      inputs: {
        ageYears: 26,
        weightKg: 70,
        heightCm: 175,
        calculationSex: 'male',
        activityLevel: 'moderate',
        goal: 'fat_loss',
        requestedWeeklyWeightChangeKg: -0.4,
      },
      bmrCalories: 1669,
      activityFactor: 1.55,
      tdeeCalories: 2587,
      requestedDailyEnergyDeltaKcal: -440,
      appliedDailyEnergyDeltaKcal: -440,
      deltaWasClamped: false,
      goalAdjustedCalories: 2147,
      permissibleCalories: { min: 2047, max: 2247 },
      proteinGrams: { min: 126, max: 168 },
      fatGrams: { min: 42, max: 70 },
    });
    expect(ENERGY_DENSITY_KCAL_PER_KG).toBe(7_700);
  });

  it('converts pounds before formula and macro-range calculations', () => {
    const result = calculateNutritionEnergyMetrics(
      {
        ...context,
        latestWeight: {
          ...context.latestWeight!,
          value: 154.3235835,
          unit: 'lb',
        },
      },
      readiness,
    );

    expect(result.inputs.weightKg).toBe(70);
    expect(result.bmrCalories).toBe(1669);
    expect(result.proteinGrams).toEqual({ min: 126, max: 168 });
  });

  it('clamps an aggressive requested deficit to the policy ceiling', () => {
    const result = calculateNutritionEnergyMetrics(
      {
        ...context,
        fitnessProfile: {
          ...context.fitnessProfile!,
          targetWeeklyWeightChangeKg: -2,
        },
      },
      readiness,
    );

    expect(result.requestedDailyEnergyDeltaKcal).toBe(-2200);
    expect(result.appliedDailyEnergyDeltaKcal).toBe(-647);
    expect(result.deltaWasClamped).toBe(true);
    expect(result.goalAdjustedCalories).toBe(1940);
  });

  it('keeps maintain and recomposition targets calorie-neutral', () => {
    for (const goal of ['maintain', 'recomposition'] as const) {
      const result = calculateNutritionEnergyMetrics(
        {
          ...context,
          fitnessProfile: {
            ...context.fitnessProfile!,
            goal,
            targetWeeklyWeightChangeKg: -1,
          },
        },
        readiness,
      );

      expect(result.inputs.requestedWeeklyWeightChangeKg).toBe(0);
      expect(result.appliedDailyEnergyDeltaKcal).toBe(0);
      expect(result.goalAdjustedCalories).toBe(result.tdeeCalories);
    }
  });

  it('uses the female formula constant deterministically', () => {
    const result = calculateNutritionEnergyMetrics(
      {
        ...context,
        fitnessProfile: {
          ...context.fitnessProfile!,
          calculationSex: 'female',
          goal: 'muscle_gain',
          targetWeeklyWeightChangeKg: 0.25,
        },
      },
      readiness,
    );

    expect(result.bmrCalories).toBe(1503);
    expect(result.requestedDailyEnergyDeltaKcal).toBe(275);
    expect(result.appliedDailyEnergyDeltaKcal).toBe(275);
    expect(result.deltaWasClamped).toBe(false);
  });
});
