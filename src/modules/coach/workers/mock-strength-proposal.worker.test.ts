import { describe, expect, it } from 'vitest';

import type { StrengthCoachContext } from '../context/strength-context-builder.js';
import { createMockStrengthProposal } from './mock-strength-proposal.worker.js';

const context: StrengthCoachContext = {
  schemaVersion: 1,
  generatedAt: '2026-07-22T12:00:00.000Z',
  userId: '11111111-1111-4111-8111-111111111111',
  requestedSessionId: null,
  primarySessionId: '22222222-2222-4222-8222-222222222222',
  latestWeight: null,
  history: {
    requestedLimit: 8,
    sessionCount: 1,
    completedSetCount: 3,
    distinctExerciseCount: 1,
    earliestStartedAt: '2026-07-22T10:00:00.000Z',
    latestFinishedAt: '2026-07-22T11:00:00.000Z',
  },
  sessions: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      revision: 1,
      workoutId: 'push-a',
      workoutTitle: 'Push A',
      startedAt: '2026-07-22T10:00:00.000Z',
      finishedAt: '2026-07-22T11:00:00.000Z',
      durationMinutes: 60,
      notes: null,
      sets: [
        {
          id: '33333333-3333-4333-8333-333333333333',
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
        {
          id: '44444444-4444-4444-8444-444444444444',
          exerciseId: 'bench-press',
          exerciseName: 'Bench Press',
          exerciseOrder: 0,
          setOrder: 1,
          weight: 80,
          reps: 8,
          completed: true,
          targetRpe: 8,
          actualRpe: 8.5,
        },
        {
          id: '55555555-5555-4555-8555-555555555555',
          exerciseId: 'bench-press',
          exerciseName: 'Bench Press',
          exerciseOrder: 0,
          setOrder: 2,
          weight: 80,
          reps: 8,
          completed: true,
          targetRpe: 8,
          actualRpe: 9.5,
        },
      ],
    },
  ],
};

describe('mock strength proposal worker', () => {
  it('adjusts load deterministically from recorded RPE and rounds to 0.5 kg', () => {
    const result = createMockStrengthProposal(context);

    expect(
      result.sets.map((set) => ({
        adjustment: set.adjustment,
        weight: set.weight,
      })),
    ).toEqual([
      { adjustment: 'increase', weight: 82 },
      { adjustment: 'maintain', weight: 80 },
      { adjustment: 'decrease', weight: 78 },
    ]);
    expect(result.sets.every((set) => set.targetRpe === 8)).toBe(true);
    expect(result.summary).toBe(
      '1 increased, 1 maintained, 1 reduced based on recorded RPE.',
    );
  });
});
