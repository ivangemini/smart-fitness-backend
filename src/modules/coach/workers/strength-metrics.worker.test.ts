import { describe, expect, it } from 'vitest';

import {
  calculateEstimatedOneRepMax,
  calculateStrengthMetrics,
  calculateVolumeChangePercent,
  ESTIMATED_ONE_REP_MAX_MAX_REPS,
} from './strength-metrics.worker.js';

describe('strength metrics worker', () => {
  it('calculates low-rep Epley estimated one-rep max deterministically', () => {
    expect(calculateEstimatedOneRepMax(100, 1)).toBe(100);
    expect(calculateEstimatedOneRepMax(100, 5)).toBe(116.67);
    expect(calculateEstimatedOneRepMax(0, 10)).toBeNull();
    expect(
      calculateEstimatedOneRepMax(100, ESTIMATED_ONE_REP_MAX_MAX_REPS + 1),
    ).toBeNull();
  });

  it('aggregates completed volume, reps, e1RM and RPE by exercise', () => {
    const metrics = calculateStrengthMetrics([
      {
        exerciseId: 'bench-press',
        weight: 80,
        reps: 8,
        completed: true,
        actualRpe: 8,
      },
      {
        exerciseId: 'bench-press',
        weight: 82.5,
        reps: 6,
        completed: true,
        actualRpe: 8.5,
      },
      {
        exerciseId: 'squat',
        weight: 100,
        reps: 5,
        completed: true,
        actualRpe: 9,
      },
      {
        exerciseId: 'squat',
        weight: 120,
        reps: 3,
        completed: false,
        actualRpe: 10,
      },
    ]);

    expect(metrics).toEqual(
      expect.objectContaining({
        estimatedOneRepMaxMaxReps: 12,
        completedSets: 3,
        totalReps: 19,
        totalTonnage: 1635,
        averageActualRpe: 8.5,
      }),
    );
    expect(metrics.byExercise).toEqual([
      {
        exerciseId: 'bench-press',
        completedSets: 2,
        totalReps: 14,
        tonnage: 1135,
        maxEstimatedOneRepMax: 101.33,
        averageActualRpe: 8.25,
      },
      {
        exerciseId: 'squat',
        completedSets: 1,
        totalReps: 5,
        tonnage: 500,
        maxEstimatedOneRepMax: 116.67,
        averageActualRpe: 9,
      },
    ]);
  });

  it('calculates volume change and leaves a zero baseline undefined', () => {
    expect(calculateVolumeChangePercent(1000, 1100)).toBe(10);
    expect(calculateVolumeChangePercent(1000, 850)).toBe(-15);
    expect(calculateVolumeChangePercent(0, 100)).toBeNull();
  });

  it('rejects invalid numerical and noncanonical RPE inputs', () => {
    expect(() => calculateEstimatedOneRepMax(-1, 5)).toThrow();
    expect(() =>
      calculateStrengthMetrics([
        {
          exerciseId: 'bench-press',
          weight: 80,
          reps: 8.5,
          completed: true,
        },
      ]),
    ).toThrow('reps must be an integer');
    expect(() =>
      calculateStrengthMetrics([
        {
          exerciseId: 'bench-press',
          weight: 80,
          reps: 8,
          completed: true,
          actualRpe: 8.3,
        },
      ]),
    ).toThrow('actualRpe must be between 6 and 10 in 0.5 increments');
  });
});
