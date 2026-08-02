import { describe, expect, it, vi } from 'vitest';

import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';
import type { CoachRunRow } from '../../schema/coach/index.js';
import {
  buildCombinedStrengthApplicationProvenance,
  resolveCurrentCombinedStrengthSourceRevision,
} from './combined-strength-source-provenance.js';

const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const runId = '33333333-3333-4333-8333-333333333333';
const sessionId = '44444444-4444-4444-8444-444444444444';
const setId = '55555555-5555-4555-8555-555555555555';
const templateId = '66666666-6666-4666-8666-666666666666';
const timestamp = new Date('2026-07-24T12:00:00.000Z');

const sourceSet = {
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
};

const strengthChild = (
  revision: number | undefined = 7,
): CoachRunWithAgents => {
  const session = {
    id: sessionId,
    workoutId: 'push-a',
    workoutTitle: 'Push A',
    startedAt: '2026-07-24T10:00:00.000Z',
    finishedAt: '2026-07-24T11:00:00.000Z',
    durationMinutes: 60,
    notes: null,
    sets: [sourceSet],
    ...(revision === undefined ? {} : { revision }),
  };
  const run: CoachRunRow = {
    id: runId,
    userId,
    domain: 'strength',
    requestType: 'next_workout_proposal',
    status: 'completed',
    idempotencyKey: null,
    requestData: {},
    contextSnapshot: { schemaVersion: 1, sessions: [session] },
    result: {},
    error: null,
    policyVersions: {},
    requestedAt: timestamp,
    startedAt: timestamp,
    completedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  return { run, agentRuns: [] };
};

const createRepositories = (
  input: {
    currentRevision?: bigint;
    currentWeight?: number;
    missing?: boolean;
  } = {},
) => {
  const getCompletedSessionById = vi.fn(
    async (requestedUserId: string, requestedSessionId: string) =>
      input.missing ||
      requestedUserId !== userId ||
      requestedSessionId !== sessionId
        ? null
        : {
            id: sessionId,
            revision: input.currentRevision ?? 7n,
            startedAt: new Date('2026-07-24T10:00:00.000Z'),
            endedAt: new Date('2026-07-24T11:00:00.000Z'),
            durationMinutes: 60,
            notes: null,
            sessionData: { workoutTitle: 'Push A' },
          },
  );
  const listSetsForSessions = vi.fn(async () => [
    {
      ...sourceSet,
      weight: input.currentWeight ?? sourceSet.weight,
      workoutSessionId: sessionId,
    },
  ]);
  return {
    repositories: {
      strengthContext: { getCompletedSessionById, listSetsForSessions },
    } as unknown as RepositoryLayer,
    getCompletedSessionById,
    listSetsForSessions,
  };
};

describe('Combined Strength source provenance', () => {
  it('returns the ownership-scoped current revision when it matches the proposal', async () => {
    const harness = createRepositories();

    await expect(
      resolveCurrentCombinedStrengthSourceRevision({
        repositories: harness.repositories,
        userId,
        strength: strengthChild(),
        sourceSessionId: sessionId,
      }),
    ).resolves.toBe(7);
    expect(harness.getCompletedSessionById).toHaveBeenCalledWith(
      userId,
      sessionId,
    );
    expect(harness.listSetsForSessions).not.toHaveBeenCalled();
  });

  it('rejects a changed revision before any legacy set lookup', async () => {
    const harness = createRepositories({ currentRevision: 8n });

    await expect(
      resolveCurrentCombinedStrengthSourceRevision({
        repositories: harness.repositories,
        userId,
        strength: strengthChild(),
        sourceSessionId: sessionId,
      }),
    ).rejects.toMatchObject({
      code: 'COACH_SOURCE_SESSION_STALE',
      details: { proposalRevision: 7, currentRevision: 8 },
    });
    expect(harness.listSetsForSessions).not.toHaveBeenCalled();
  });

  it('supports legacy child runs only when completed source sets still match exactly', async () => {
    const matching = createRepositories({ currentRevision: 9n });
    await expect(
      resolveCurrentCombinedStrengthSourceRevision({
        repositories: matching.repositories,
        userId,
        strength: strengthChild(undefined),
        sourceSessionId: sessionId,
      }),
    ).resolves.toBe(9);

    const changed = createRepositories({
      currentRevision: 9n,
      currentWeight: 82.5,
    });
    await expect(
      resolveCurrentCombinedStrengthSourceRevision({
        repositories: changed.repositories,
        userId,
        strength: strengthChild(undefined),
        sourceSessionId: sessionId,
      }),
    ).rejects.toMatchObject({ code: 'COACH_SOURCE_SESSION_STALE' });
  });

  it('fails closed when the ownership-scoped source session is unavailable', async () => {
    const missing = createRepositories({ missing: true });
    await expect(
      resolveCurrentCombinedStrengthSourceRevision({
        repositories: missing.repositories,
        userId: otherUserId,
        strength: strengthChild(),
        sourceSessionId: sessionId,
      }),
    ).rejects.toMatchObject({ code: 'COACH_SOURCE_SESSION_UNAVAILABLE' });
  });

  it('builds immutable source-to-template revision provenance', () => {
    expect(
      buildCombinedStrengthApplicationProvenance({
        sourceSessionId: sessionId,
        sourceSessionRevision: 7,
        templateId,
        appliedRevision: 12,
      }),
    ).toEqual({
      schemaVersion: 1,
      sourceFingerprint: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
      sources: [
        {
          entityType: 'workout_session',
          entityId: sessionId,
          revision: 7,
        },
      ],
      appliedEntity: {
        entityType: 'workout_template',
        entityId: templateId,
        revision: 12,
      },
    });
  });
});
