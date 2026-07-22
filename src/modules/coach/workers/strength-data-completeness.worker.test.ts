import { describe, expect, it } from 'vitest';

import type { StrengthCoachContext } from '../context/strength-context-builder.js';
import { evaluateStrengthDataCompleteness } from './strength-data-completeness.worker.js';

const makeContext = (overrides: Partial<StrengthCoachContext> = {}): StrengthCoachContext => ({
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
  sessions: [],
  ...overrides,
});

describe('strength data completeness worker', () => {
  it('accepts sufficient training data while reporting missing body weight as a warning', () => {
    const result = evaluateStrengthDataCompleteness(makeContext());

    expect(result.status).toBe('sufficient');
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: 'BODY_WEIGHT_UNAVAILABLE', severity: 'warning' }),
    );
  });

  it('rejects a context without enough completed sets or a primary session', () => {
    const context = makeContext({
      primarySessionId: null,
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
});
