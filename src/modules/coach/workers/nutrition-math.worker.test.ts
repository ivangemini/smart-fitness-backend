import { describe, expect, it } from 'vitest';

import type { NutritionCoachContext } from '../context/nutrition-context-builder.js';
import {
  calculateNutritionMetrics,
  NUTRITION_MATH_POLICY_VERSION,
} from './nutrition-math.worker.js';

const context: NutritionCoachContext = {
  schemaVersion: 2,
  generatedAt: '2026-07-22T15:30:00.000Z',
  userId: '11111111-1111-4111-8111-111111111111',
  period: {
    lookbackDays: 3,
    startDate: '2026-07-20',
    endDate: '2026-07-22',
    startInclusive: '2026-07-20T00:00:00.000Z',
    endExclusive: '2026-07-23T00:00:00.000Z',
  },
  fitnessProfile: null,
  target: {
    id: '22222222-2222-4222-8222-222222222222',
    revision: 9,
    effectiveFrom: '2026-07-01T00:00:00.000Z',
    effectiveTo: null,
    calories: 2200,
    protein: 170,
    carbs: 250,
    fats: 70,
    fiber: null,
    waterMl: null,
  },
  latestWeight: {
    value: 70,
    unit: 'kg',
    measuredAt: '2026-07-21T08:00:00.000Z',
  },
  entries: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Day one total',
      brandName: null,
      source: 'manual',
      consumedAt: '2026-07-20T12:00:00.000Z',
      date: '2026-07-20',
      mealType: 'lunch',
      quantity: 1,
      unit: 'serving',
      calories: 2000,
      protein: 150,
      carbs: 220,
      fats: 65,
    },
    {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Day three total',
      brandName: null,
      source: 'manual',
      consumedAt: '2026-07-22T12:00:00.000Z',
      date: '2026-07-22',
      mealType: 'lunch',
      quantity: 1,
      unit: 'serving',
      calories: 2400,
      protein: 180,
      carbs: 280,
      fats: 75,
    },
  ],
};

describe('nutrition math worker', () => {
  it('separates calendar-day and tracked-day averages', () => {
    const metrics = calculateNutritionMetrics(context);

    expect(metrics.policyVersion).toBe(NUTRITION_MATH_POLICY_VERSION);
    expect(metrics.dataCompleteness).toEqual({
      entryCount: 2,
      trackedDays: 2,
      missingDays: 1,
      coveragePercent: 66.67,
      status: 'insufficient',
    });
    expect(metrics.totals).toEqual({
      calories: 4400,
      protein: 330,
      carbs: 500,
      fats: 140,
    });
    expect(metrics.averages.perCalendarDay).toEqual({
      calories: 1466.67,
      protein: 110,
      carbs: 166.67,
      fats: 46.67,
    });
    expect(metrics.averages.perTrackedDay).toEqual({
      calories: 2200,
      protein: 165,
      carbs: 250,
      fats: 70,
    });
    expect(metrics.targetComparison).toMatchObject({
      daysWithinCaloriesTenPercent: 2,
      trackedDayAdherencePercent: 100,
      averageTrackedDayDelta: { calories: 0, protein: -5, carbs: 0, fats: 0 },
    });
    expect(metrics.proteinPerKg).toEqual({
      weightKg: 70,
      averageCalendarDay: 1.57,
      averageTrackedDay: 2.36,
    });
    expect(metrics.days[1]).toMatchObject({
      date: '2026-07-21',
      tracked: false,
      entryCount: 0,
      caloriesWithinTenPercent: false,
    });
  });

  it('returns null target and protein comparisons when baselines are unavailable', () => {
    const metrics = calculateNutritionMetrics({
      ...context,
      target: null,
      latestWeight: null,
      entries: [],
    });

    expect(metrics.targetComparison).toBeNull();
    expect(metrics.proteinPerKg).toBeNull();
    expect(metrics.averages.perTrackedDay).toBeNull();
    expect(metrics.dataCompleteness.trackedDays).toBe(0);
  });
});
