import { describe, expect, it } from 'vitest';

import type { NutritionCoachContext } from '../context/nutrition-context-builder.js';
import { calculateNutritionWeightTrend } from './nutrition-weight-trend.worker.js';

const makeContext = (
  weightHistory: NonNullable<NutritionCoachContext['weightHistory']>,
): NutritionCoachContext => ({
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
  target: null,
  latestWeight: weightHistory.at(-1) ?? null,
  weightHistory,
  entries: [],
});

describe('nutrition weight trend worker', () => {
  it('uses daily medians and linear regression to calculate kg per week', () => {
    const result = calculateNutritionWeightTrend(
      makeContext([
        { value: 70.2, unit: 'kg', measuredAt: '2026-07-01T07:00:00.000Z' },
        { value: 69.8, unit: 'kg', measuredAt: '2026-07-01T19:00:00.000Z' },
        { value: 69.5, unit: 'kg', measuredAt: '2026-07-08T07:00:00.000Z' },
        { value: 69, unit: 'kg', measuredAt: '2026-07-15T07:00:00.000Z' },
      ]),
    );

    expect(result).toMatchObject({
      policyVersion: 'nutrition-weight-trend-v1',
      status: 'available',
      inputMeasurementCount: 4,
      supportedMeasurementCount: 4,
      ignoredMeasurementCount: 0,
      dailyPointCount: 3,
      spanDays: 14,
      firstDailyWeightKg: 70,
      lastDailyWeightKg: 69,
      slopeKgPerWeek: -0.5,
    });
    expect(result.dailyPoints[0]).toEqual({
      date: '2026-07-01',
      weightKg: 70,
      measurementCount: 2,
    });
  });

  it('normalizes pounds before calculating the trend', () => {
    const result = calculateNutritionWeightTrend(
      makeContext([
        { value: 154.324, unit: 'lb', measuredAt: '2026-07-01T07:00:00.000Z' },
        { value: 153.221, unit: 'lbs', measuredAt: '2026-07-08T07:00:00.000Z' },
        {
          value: 152.119,
          unit: 'pounds',
          measuredAt: '2026-07-15T07:00:00.000Z',
        },
      ]),
    );

    expect(result.status).toBe('available');
    expect(result.firstDailyWeightKg).toBeCloseTo(70, 2);
    expect(result.lastDailyWeightKg).toBeCloseTo(69, 2);
    expect(result.slopeKgPerWeek).toBeCloseTo(-0.5, 2);
  });

  it('returns insufficient data for too few days or too short a span', () => {
    expect(
      calculateNutritionWeightTrend(
        makeContext([
          { value: 70, unit: 'kg', measuredAt: '2026-07-01T07:00:00.000Z' },
          { value: 69.8, unit: 'kg', measuredAt: '2026-07-03T07:00:00.000Z' },
          { value: 69.7, unit: 'kg', measuredAt: '2026-07-05T07:00:00.000Z' },
        ]),
      ),
    ).toMatchObject({
      status: 'insufficient_data',
      dailyPointCount: 3,
      spanDays: 4,
      slopeKgPerWeek: null,
    });
  });

  it('returns unsupported_unit when no measurement can be normalized', () => {
    expect(
      calculateNutritionWeightTrend(
        makeContext([
          { value: 11, unit: 'stone', measuredAt: '2026-07-01T07:00:00.000Z' },
          {
            value: 10.9,
            unit: 'stone',
            measuredAt: '2026-07-08T07:00:00.000Z',
          },
          {
            value: 10.8,
            unit: 'stone',
            measuredAt: '2026-07-15T07:00:00.000Z',
          },
        ]),
      ),
    ).toMatchObject({
      status: 'unsupported_unit',
      supportedMeasurementCount: 0,
      ignoredMeasurementCount: 3,
      unsupportedUnits: ['stone'],
      slopeKgPerWeek: null,
    });
  });

  it('blocks an implausible regression slope instead of passing it to the model', () => {
    expect(
      calculateNutritionWeightTrend(
        makeContext([
          { value: 70, unit: 'kg', measuredAt: '2026-07-01T07:00:00.000Z' },
          { value: 85, unit: 'kg', measuredAt: '2026-07-08T07:00:00.000Z' },
          { value: 100, unit: 'kg', measuredAt: '2026-07-15T07:00:00.000Z' },
        ]),
      ),
    ).toMatchObject({
      status: 'implausible_trend',
      slopeKgPerWeek: null,
    });
  });

  it('ignores invalid measurements while retaining supported points', () => {
    const result = calculateNutritionWeightTrend(
      makeContext([
        { value: 70, unit: 'kg', measuredAt: '2026-07-01T07:00:00.000Z' },
        { value: 10, unit: 'kg', measuredAt: '2026-07-04T07:00:00.000Z' },
        { value: 69.5, unit: 'kg', measuredAt: '2026-07-08T07:00:00.000Z' },
        { value: 69, unit: 'kg', measuredAt: '2026-07-15T07:00:00.000Z' },
      ]),
    );

    expect(result).toMatchObject({
      status: 'available',
      supportedMeasurementCount: 3,
      ignoredMeasurementCount: 1,
      slopeKgPerWeek: -0.5,
    });
  });
});
