import { describe, expect, it, vi } from 'vitest';

import type {
  StrengthContextSessionRecord,
  StrengthContextSetRecord,
  StrengthContextWeightRecord,
} from '../../../repositories/index.js';
import { buildStrengthCoachContext } from './strength-context-builder.js';

const userId = '11111111-1111-4111-8111-111111111111';
const requestedSessionId = '22222222-2222-4222-8222-222222222222';
const recentSessionId = '33333333-3333-4333-8333-333333333333';

const makeReader = () => ({
  listRecentCompletedSessions: vi.fn<
    () => Promise<StrengthContextSessionRecord[]>
  >(async () => [
    {
      id: recentSessionId,
      revision: 3n,
      startedAt: new Date('2026-07-20T10:00:00.000Z'),
      endedAt: new Date('2026-07-20T11:00:00.000Z'),
      durationMinutes: 60,
      notes: null,
      sessionData: { workoutId: 'push-a', workoutTitle: 'Push A' },
    },
  ]),
  getCompletedSessionById: vi.fn<
    () => Promise<StrengthContextSessionRecord | null>
  >(async () => ({
    id: requestedSessionId,
    revision: 5n,
    startedAt: new Date('2026-07-18T10:00:00.000Z'),
    endedAt: new Date('2026-07-18T11:30:00.000Z'),
    durationMinutes: 90,
    notes: 'Requested session',
    sessionData: { workoutId: 'full-body', workoutTitle: 'Full Body' },
  })),
  listSetsForSessions: vi.fn<() => Promise<StrengthContextSetRecord[]>>(
    async () => [
      {
        id: '44444444-4444-4444-8444-444444444444',
        workoutSessionId: requestedSessionId,
        exerciseId: 'bench-press',
        exerciseName: 'Bench Press',
        exerciseOrder: 0,
        setOrder: 1,
        weight: 82.5,
        reps: 6,
        completed: true,
        targetRpe: 8,
        actualRpe: 8.5,
      },
      {
        id: '55555555-5555-4555-8555-555555555555',
        workoutSessionId: requestedSessionId,
        exerciseId: 'bench-press',
        exerciseName: 'Bench Press',
        exerciseOrder: 0,
        setOrder: 0,
        weight: 80,
        reps: 8,
        completed: true,
        targetRpe: 8,
        actualRpe: 8,
      },
    ],
  ),
  getLatestWeight: vi.fn<() => Promise<StrengthContextWeightRecord | null>>(
    async () => ({
      value: 69.5,
      unit: 'kg',
      measuredAt: new Date('2026-07-22T08:00:00.000Z'),
    }),
  ),
});

describe('strength context builder', () => {
  it('includes the requested session, revision, normalized sets and reproducible summary fields', async () => {
    const reader = makeReader();
    const context = await buildStrengthCoachContext(
      reader,
      { userId, requestedSessionId, historyLimit: 8 },
      new Date('2026-07-22T12:00:00.000Z'),
    );

    expect(context).toEqual(
      expect.objectContaining({
        schemaVersion: 1,
        generatedAt: '2026-07-22T12:00:00.000Z',
        requestedSessionId,
        primarySessionId: requestedSessionId,
        latestWeight: {
          value: 69.5,
          unit: 'kg',
          measuredAt: '2026-07-22T08:00:00.000Z',
        },
        history: expect.objectContaining({
          sessionCount: 2,
          completedSetCount: 2,
          distinctExerciseCount: 1,
        }),
      }),
    );
    expect(context.sessions[0]?.revision).toBe(5);
    expect(context.sessions[0]?.id).toBe(requestedSessionId);
    expect(context.sessions[0]?.sets.map((set) => set.setOrder)).toEqual([
      0, 1,
    ]);
    expect(reader.listSetsForSessions).toHaveBeenCalledWith(userId, [
      requestedSessionId,
      recentSessionId,
    ]);
  });

  it('rejects an unknown requested completed session', async () => {
    const reader = makeReader();
    reader.getCompletedSessionById.mockResolvedValueOnce(null);

    await expect(
      buildStrengthCoachContext(reader, { userId, requestedSessionId }),
    ).rejects.toMatchObject({
      code: 'COACH_WORKOUT_SESSION_NOT_FOUND',
      statusCode: 404,
    });
  });
});
