import { describe, expect, it } from 'vitest';

import type { StrengthCoachContext } from '../context/strength-context-builder.js';
import type { StrengthMetrics } from '../workers/strength-metrics.worker.js';
import { buildStrengthAgentContext } from './strength-agent-context.js';

const sessionId = '11111111-1111-4111-8111-111111111111';
const setId = '22222222-2222-4222-8222-222222222222';

const context: StrengthCoachContext = {
  schemaVersion: 1,
  generatedAt: '2026-07-23T12:00:00.000Z',
  userId: '33333333-3333-4333-8333-333333333333',
  requestedSessionId: null,
  primarySessionId: sessionId,
  latestWeight: {
    value: 70,
    unit: 'kg',
    measuredAt: '2026-07-22T08:00:00.000Z',
  },
  history: {
    requestedLimit: 8,
    sessionCount: 2,
    completedSetCount: 4,
    distinctExerciseCount: 1,
    earliestStartedAt: '2026-07-16T10:00:00.000Z',
    latestFinishedAt: '2026-07-23T11:00:00.000Z',
  },
  sessions: [
    {
      id: sessionId,
      revision: 7,
      workoutId: null,
      workoutTitle: 'Upper body',
      startedAt: '2026-07-23T10:00:00.000Z',
      finishedAt: '2026-07-23T11:00:00.000Z',
      durationMinutes: 60,
      notes: null,
      sets: [
        {
          id: setId,
          exerciseId: 'bench-press',
          exerciseName: 'Bench Press',
          exerciseOrder: 0,
          setOrder: 0,
          weight: 80,
          reps: 8,
          completed: true,
          targetRpe: 8,
          actualRpe: 7.5,
        },
      ],
    },
  ],
};

const metrics: StrengthMetrics = {
  policyVersion: 'strength-metrics-v2',
  estimatedOneRepMaxFormula: 'epley-low-rep-v1',
  estimatedOneRepMaxMaxReps: 12,
  completedSets: 1,
  totalReps: 8,
  totalTonnage: 640,
  averageActualRpe: 7.5,
  byExercise: [
    {
      exerciseId: 'bench-press',
      completedSets: 1,
      totalReps: 8,
      tonnage: 640,
      maxEstimatedOneRepMax: 101.33,
      averageActualRpe: 7.5,
    },
  ],
};

describe('strength agent context', () => {
  it('builds a purpose-specific immutable source snapshot and deterministic policy', () => {
    expect(
      buildStrengthAgentContext({ context, primaryMetrics: metrics }),
    ).toEqual({
      schemaVersion: 1,
      sourceSession: {
        id: sessionId,
        revision: 7,
        workoutTitle: 'Upper body',
        finishedAt: '2026-07-23T11:00:00.000Z',
        durationMinutes: 60,
        sets: [
          {
            id: setId,
            exerciseId: 'bench-press',
            exerciseName: 'Bench Press',
            weight: 80,
            reps: 8,
            actualRpe: 7.5,
          },
        ],
      },
      deterministicMetrics: {
        previousTonnage: 640,
        completedSets: 1,
        totalReps: 8,
        averageActualRpe: 7.5,
        byExercise: metrics.byExercise,
      },
      policy: {
        allowedExerciseIds: ['bench-press'],
        maximumVolumeIncreasePercent: 15,
        maximumWeightIncreasePercent: 5,
        maximumWeightDecreasePercent: 10,
        maximumRepsDelta: 2,
        minimumTargetRpe: 6,
        maximumTargetRpe: 10,
      },
    });
  });

  it('rejects a context without completed source sets', () => {
    expect(() =>
      buildStrengthAgentContext({
        context: {
          ...context,
          sessions: [
            {
              ...context.sessions[0]!,
              sets: [{ ...context.sessions[0]!.sets[0]!, completed: false }],
            },
          ],
        },
        primaryMetrics: metrics,
      }),
    ).toThrow('requires completed source sets');
  });
});
