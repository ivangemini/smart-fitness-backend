import { describe, expect, it } from 'vitest';

import type { NutritionCoachContext } from '../context/nutrition-context-builder.js';
import type { NutritionAgentReadiness } from '../workers/nutrition-agent-readiness.worker.js';
import type { NutritionEnergyMetrics } from '../workers/nutrition-energy.worker.js';
import type { NutritionMathMetrics } from '../workers/nutrition-math.worker.js';
import { buildNutritionAgentContext } from './nutrition-agent-context.js';

const context: NutritionCoachContext = {
  schemaVersion: 2,
  weightContextVersion: 1,
  generatedAt: '2026-07-23T12:00:00.000Z',
  userId: '11111111-1111-4111-8111-111111111111',
  period: {
    lookbackDays: 14,
    startDate: '2026-07-10',
    endDate: '2026-07-23',
    startInclusive: '2026-07-10T00:00:00.000Z',
    endExclusive: '2026-07-24T00:00:00.000Z',
  },
  weightPeriod: {
    lookbackDays: 42,
    startInclusive: '2026-06-12T00:00:00.000Z',
    endExclusive: '2026-07-24T00:00:00.000Z',
  },
  fitnessProfile: null,
  target: {
    id: '22222222-2222-4222-8222-222222222222',
    revision: 4,
    effectiveFrom: '2026-07-01T00:00:00.000Z',
    effectiveTo: null,
    calories: 2_200,
    protein: 170,
    carbs: 250,
    fats: 70,
    fiber: null,
    waterMl: null,
  },
  latestWeight: {
    value: 69,
    unit: 'kg',
    measuredAt: '2026-07-15T07:00:00.000Z',
  },
  weightHistory: [
    { value: 70, unit: 'kg', measuredAt: '2026-07-01T07:00:00.000Z' },
    { value: 69.5, unit: 'kg', measuredAt: '2026-07-08T07:00:00.000Z' },
    { value: 69, unit: 'kg', measuredAt: '2026-07-15T07:00:00.000Z' },
  ],
  entries: [],
};

const metrics = {
  dataCompleteness: {
    entryCount: 12,
    trackedDays: 10,
    missingDays: 4,
    coveragePercent: 71.43,
    status: 'partial',
  },
  averages: {
    perCalendarDay: { calories: 1_600, protein: 120, carbs: 180, fats: 55 },
    perTrackedDay: { calories: 2_240, protein: 168, carbs: 252, fats: 77 },
  },
} as unknown as NutritionMathMetrics;

const readiness: Extract<NutritionAgentReadiness, { status: 'ready' }> = {
  policyVersion: 'nutrition-agent-readiness-v1',
  status: 'ready',
  ageYears: 26,
  profileRevision: 4,
  trackedDays: 10,
};

const energy = {
  inputs: { goal: 'fat_loss' },
  bmrCalories: 1_669,
  tdeeCalories: 2_587,
  goalAdjustedCalories: 2_147,
  permissibleCalories: { min: 2_047, max: 2_247 },
  proteinGrams: { min: 126, max: 168 },
  fatGrams: { min: 42, max: 70 },
} as unknown as NutritionEnergyMetrics;

describe('nutrition agent context', () => {
  it('contains only validated metrics, adherence, weight trend and bounded policy inputs', () => {
    expect(
      buildNutritionAgentContext({ context, metrics, readiness, energy }),
    ).toEqual({
      schemaVersion: 1,
      goal: 'fat_loss',
      currentTarget: { calories: 2_200, protein: 170, carbs: 250, fats: 70 },
      deterministicMetrics: {
        bmrCalories: 1_669,
        tdeeCalories: 2_587,
        goalAdjustedCalories: 2_147,
        permissibleCalories: { min: 2_047, max: 2_247 },
        proteinGrams: { min: 126, max: 168 },
        fatGrams: { min: 42, max: 70 },
      },
      adherence: {
        lookbackDays: 14,
        trackedDays: 10,
        coveragePercent: 71.43,
        averageTrackedCalories: 2_240,
        averageTrackedProtein: 168,
        weightTrendKgPerWeek: -0.5,
      },
      policy: {
        maximumCalorieChange: 150,
        minimumAdjustmentCadenceDays: 7,
        maximumAdjustmentCadenceDays: 21,
      },
    });
  });

  it('keeps weight trend null when the deterministic worker has insufficient data', () => {
    const agentContext = buildNutritionAgentContext({
      context: {
        ...context,
        weightHistory: [
          { value: 70, unit: 'kg', measuredAt: '2026-07-15T07:00:00.000Z' },
        ],
      },
      metrics,
      readiness,
      energy,
    });

    expect(agentContext.adherence.weightTrendKgPerWeek).toBeNull();
  });

  it('rejects context without a tracked-day average', () => {
    const metricsWithoutTrackedAverage: NutritionMathMetrics = {
      ...metrics,
      averages: {
        perCalendarDay: metrics.averages.perCalendarDay,
        perTrackedDay: null,
      },
    };

    expect(() =>
      buildNutritionAgentContext({
        context,
        metrics: metricsWithoutTrackedAverage,
        readiness,
        energy,
      }),
    ).toThrow('requires a tracked-day average');
  });
});
