import { describe, expect, it, vi } from 'vitest';

import {
  buildNutritionCoachContext,
  NUTRITION_CONTEXT_SCHEMA_VERSION,
  NUTRITION_WEIGHT_TREND_LOOKBACK_DAYS,
} from './nutrition-context-builder.js';

const userId = '11111111-1111-4111-8111-111111111111';

describe('nutrition context builder', () => {
  it('builds a bounded UTC snapshot from materialized records', async () => {
    const reader = {
      listFoodEntries: vi.fn(async () => [
        {
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Rice',
          brandName: null,
          source: 'manual',
          consumedAt: new Date('2026-07-22T12:00:00.000Z'),
          mealType: 'lunch',
          quantity: 250,
          unit: 'g',
          calories: 300,
          proteinGrams: 6,
          carbsGrams: 66,
          fatGrams: 1,
        },
      ]),
      getActiveTarget: vi.fn(async () => ({
        id: '33333333-3333-4333-8333-333333333333',
        revision: 7n,
        effectiveFrom: new Date('2026-07-01T00:00:00.000Z'),
        effectiveTo: null,
        calories: 2400,
        proteinGrams: 180,
        carbsGrams: 280,
        fatGrams: 70,
        fiberGrams: 30,
        waterMl: 3000,
      })),
      getLatestWeight: vi.fn(async () => ({
        value: 70,
        unit: 'kg',
        measuredAt: new Date('2026-07-21T08:00:00.000Z'),
      })),
      listWeightHistory: vi.fn(async () => [
        {
          value: 71,
          unit: 'kg',
          measuredAt: new Date('2026-07-01T08:00:00.000Z'),
        },
        {
          value: 70,
          unit: 'kg',
          measuredAt: new Date('2026-07-21T08:00:00.000Z'),
        },
      ]),
      getFitnessProfile: vi.fn(async () => ({
        id: '44444444-4444-4444-8444-444444444444',
        revision: 9n,
        dateOfBirth: new Date('2000-05-12T00:00:00.000Z'),
        calculationSex: 'male',
        heightCm: 175,
        goal: 'fat_loss',
        activityLevel: 'moderate',
        trainingExperience: 'intermediate',
        trainingDaysPerWeek: 4,
        targetWeightKg: 68,
        targetWeeklyWeightChangeKg: -0.4,
      })),
    };

    const context = await buildNutritionCoachContext(
      reader as never,
      { userId, lookbackDays: 3 },
      new Date('2026-07-22T15:30:00.000Z'),
    );

    expect(context.schemaVersion).toBe(NUTRITION_CONTEXT_SCHEMA_VERSION);
    expect(context.period).toEqual({
      lookbackDays: 3,
      startDate: '2026-07-20',
      endDate: '2026-07-22',
      startInclusive: '2026-07-20T00:00:00.000Z',
      endExclusive: '2026-07-23T00:00:00.000Z',
    });
    expect(context.weightPeriod).toEqual({
      lookbackDays: NUTRITION_WEIGHT_TREND_LOOKBACK_DAYS,
      startInclusive: '2026-06-11T00:00:00.000Z',
      endExclusive: '2026-07-23T00:00:00.000Z',
    });
    expect(reader.listFoodEntries).toHaveBeenCalledWith(
      userId,
      new Date('2026-07-20T00:00:00.000Z'),
      new Date('2026-07-23T00:00:00.000Z'),
    );
    expect(reader.listWeightHistory).toHaveBeenCalledWith(
      userId,
      new Date('2026-06-11T00:00:00.000Z'),
      new Date('2026-07-23T00:00:00.000Z'),
    );
    expect(context.entries[0]).toMatchObject({
      date: '2026-07-22',
      calories: 300,
      protein: 6,
      carbs: 66,
      fats: 1,
    });
    expect(context.fitnessProfile).toEqual({
      id: '44444444-4444-4444-8444-444444444444',
      revision: 9,
      dateOfBirth: '2000-05-12',
      calculationSex: 'male',
      heightCm: 175,
      goal: 'fat_loss',
      activityLevel: 'moderate',
      trainingExperience: 'intermediate',
      trainingDaysPerWeek: 4,
      targetWeightKg: 68,
      targetWeeklyWeightChangeKg: -0.4,
    });
    expect(context.target).toMatchObject({
      revision: 7,
      calories: 2400,
      protein: 180,
    });
    expect(context.latestWeight).toEqual({
      value: 70,
      unit: 'kg',
      measuredAt: '2026-07-21T08:00:00.000Z',
    });
    expect(context.weightHistory).toEqual([
      {
        value: 71,
        unit: 'kg',
        measuredAt: '2026-07-01T08:00:00.000Z',
      },
      {
        value: 70,
        unit: 'kg',
        measuredAt: '2026-07-21T08:00:00.000Z',
      },
    ]);
  });

  it('keeps the profile and weight history nullable/empty for deterministic review flows', async () => {
    const reader = {
      listFoodEntries: vi.fn(async () => []),
      getActiveTarget: vi.fn(async () => null),
      getLatestWeight: vi.fn(async () => null),
      listWeightHistory: vi.fn(async () => []),
      getFitnessProfile: vi.fn(async () => null),
    };

    const context = await buildNutritionCoachContext(
      reader as never,
      { userId, lookbackDays: 1 },
      new Date('2026-07-22T15:30:00.000Z'),
    );

    expect(context.fitnessProfile).toBeNull();
    expect(context.latestWeight).toBeNull();
    expect(context.weightHistory).toEqual([]);
  });

  it('rejects out-of-range lookback windows', async () => {
    const reader = {
      listFoodEntries: vi.fn(),
      getActiveTarget: vi.fn(),
      getLatestWeight: vi.fn(),
      listWeightHistory: vi.fn(),
      getFitnessProfile: vi.fn(),
    };

    await expect(
      buildNutritionCoachContext(reader as never, { userId, lookbackDays: 32 }),
    ).rejects.toThrow('lookbackDays must be an integer between 1 and 31');
    expect(reader.listFoodEntries).not.toHaveBeenCalled();
    expect(reader.listWeightHistory).not.toHaveBeenCalled();
  });
});
