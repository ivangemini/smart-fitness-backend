import { describe, expect, it } from 'vitest';

import type { StrengthCoachContext } from '../context/strength-context-builder.js';
import { evaluateStrengthDataCompleteness } from './strength-data-completeness.worker.js';

const primarySessionId = '22222222-2222-4222-8222-222222222222';

const makeContext = (
  overrides: Partial<StrengthCoachContext> = {},
): StrengthCoachContext => ({
  schemaVersion: 1,
  generatedAt: '2026-07-22T12:00:00.000Z',
  userId: '11111111-1111-4111-8111-111111111111',
  requestedSessionId: null,
  primarySessionId,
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
      id: primarySessionId,
      revision: 1,
      workoutId: 'push-a',
      workoutTitle: 'Push A',
      startedAt: '2026-07-22T10:00:00.000Z',
      finishedAt: '2026-07-22T11:00:00.000Z',
      durationMinutes: 60,
      notes: null,
      sets: Array.from({ length: 3 }, (_, index) => ({
        id: `33333333-3333-4333-8333-${String(index + 1).padStart(12, '0')}`,
        exerciseId: 'bench-press',
        exerciseName: 'Bench Press',
        exerciseOrder: 0,
        setOrder: index,
        weight: 80,
        reps: 8,
        completed: true,
        targetRpe: 8,
        actualRpe: 8,
      })),
    },
  ],
  ...overrides,
});

describe('strength data completeness worker', () => {
  it('accepts sufficient training data while reporting missing body weight as a warning', () => {
    const result = evaluateStrengthDataCompleteness(makeContext());

    expect(result.status).toBe('sufficient');
    expect(result.summary.primarySessionCompletedSets).toBe(3);
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'BODY_WEIGHT_UNAVAILABLE',
        severity: 'warning',
      }),
    );
  });

  it('rejects a context without enough completed sets or a primary session', () => {
    const context = makeContext({
      primarySessionId: null,
      sessions: [],
      history: {
        requestedLimit: 8,
        sessionCount: 0,
        completedSetCount: 1,
        distinctExerciseCount: 0,
        earliestStartedAt: null,
        latestFinishedAt: null,
      },
    });
    const result = evaluateStrengthDataCompleteness(context);

    expect(result.status).toBe('insufficient');
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'INSUFFICIENT_COMPLETED_SESSIONS',
        'INSUFFICIENT_COMPLETED_SETS',
        'INSUFFICIENT_EXERCISE_COVERAGE',
        'PRIMARY_SESSION_UNAVAILABLE',
      ]),
    );
  });

  it('rejects a primary session without completed sets even when history is otherwise sufficient', () => {
    const context = makeContext({
      sessions: [
        {
          ...makeContext().sessions[0]!,
          sets: [],
        },
      ],
    });
    const result = evaluateStrengthDataCompleteness(context);

    expect(result.status).toBe('insufficient');
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'PRIMARY_SESSION_HAS_INSUFFICIENT_COMPLETED_SETS',
        severity: 'blocking',
      }),
    );
  });
});
