import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';
import type { CoachRunRow } from '../../schema/coach/index.js';
import { createCoachRunTrustService } from './coach-run-trust-service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const parentRunId = '33333333-3333-4333-8333-333333333333';
const strengthRunId = '44444444-4444-4444-8444-444444444444';
const nutritionRunId = '55555555-5555-4555-8555-555555555555';
const sessionId = '66666666-6666-4666-8666-666666666666';
const setId = '77777777-7777-4777-8777-777777777777';
const targetId = '88888888-8888-4888-8888-888888888888';
const timestamp = new Date('2026-07-25T12:00:00.000Z');

const makeRun = (input: {
  id: string;
  domain: CoachRunRow['domain'];
  requestType: CoachRunRow['requestType'];
  status?: CoachRunRow['status'];
  contextSnapshot?: Record<string, unknown>;
  result?: Record<string, unknown> | null;
}): CoachRunWithAgents => ({
  run: {
    id: input.id,
    userId,
    domain: input.domain,
    requestType: input.requestType,
    status: input.status ?? 'completed',
    idempotencyKey: null,
    requestData: {},
    contextSnapshot: input.contextSnapshot ?? {},
    result: input.result ?? null,
    error: null,
    policyVersions: {},
    requestedAt: timestamp,
    startedAt: timestamp,
    completedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  agentRuns: [],
});

const combinedParent = (): CoachRunWithAgents =>
  makeRun({
    id: parentRunId,
    domain: 'combined',
    requestType: 'combined_proposal_review',
    result: {
      kind: 'combined-coach-proposal-review',
      review: {
        effectiveStrength: {
          status: 'modify',
          sourceSessionId: sessionId,
          sets: [{}],
          requiresExplicitConfirmation: true,
          automaticApplication: false,
        },
        nutrition: {
          changed: true,
          requiresConfirmation: true,
        },
        nutritionReconciliation: {
          approvedForConfirmation: true,
          requiresExplicitConfirmation: true,
          automaticApplication: false,
        },
      },
      childRunIds: {
        strength: strengthRunId,
        nutrition: nutritionRunId,
      },
    },
  });

const strengthChild = (): CoachRunWithAgents =>
  makeRun({
    id: strengthRunId,
    domain: 'strength',
    requestType: 'next_workout_proposal',
    contextSnapshot: {
      schemaVersion: 1,
      sessions: [
        {
          id: sessionId,
          revision: 7,
          workoutId: 'push-a',
          workoutTitle: 'Push A',
          startedAt: '2026-07-25T10:00:00.000Z',
          finishedAt: '2026-07-25T11:00:00.000Z',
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
    },
    result: {
      kind: 'strength-next-workout-proposal',
      proposal: { sourceSessionId: sessionId },
    },
  });

const nutritionChild = (): CoachRunWithAgents =>
  makeRun({
    id: nutritionRunId,
    domain: 'nutrition',
    requestType: 'nutrition_target_proposal',
    result: {
      kind: 'nutrition-target-proposal',
      targetId,
      targetRevision: 4,
      proposal: {
        currentTargets: {
          calories: 2400,
          protein: 160,
          carbs: 280,
          fats: 70,
        },
      },
      applied: false,
    },
  });

const createCombinedRepositories = () => {
  const runs = new Map<string, CoachRunWithAgents>([
    [parentRunId, combinedParent()],
    [strengthRunId, strengthChild()],
    [nutritionRunId, nutritionChild()],
  ]);
  const getWithAgents = vi.fn(async (runId: string, requestedUserId: string) =>
    requestedUserId === userId ? (runs.get(runId) ?? null) : null,
  );
  return {
    repositories: {
      coachRuns: { getWithAgents },
      nutritionTargets: {
        getById: vi.fn(async () => ({
          id: targetId,
          userId,
          revision: 5n,
          calories: 2450,
          proteinGrams: 160,
          carbsGrams: 280,
          fatGrams: 70,
          deletedAt: null,
        })),
      },
      strengthContext: {
        getCompletedSessionById: vi.fn(async () => ({
          id: sessionId,
          revision: 7n,
          startedAt: new Date('2026-07-25T10:00:00.000Z'),
          endedAt: new Date('2026-07-25T11:00:00.000Z'),
          durationMinutes: 60,
          notes: null,
          sessionData: { workoutTitle: 'Push A' },
        })),
        listSetsForSessions: vi.fn(async () => []),
      },
    } as unknown as RepositoryLayer,
    getWithAgents,
  };
};

describe('Coach run trust service', () => {
  it('returns not_applicable for a completed non-confirmable review', async () => {
    const run = makeRun({
      id: parentRunId,
      domain: 'strength',
      requestType: 'session_review',
      result: { kind: 'strength-session-review' },
    });
    const repositories = {
      coachRuns: { getWithAgents: vi.fn(async () => run) },
    } as unknown as RepositoryLayer;
    const service = createCoachRunTrustService({} as Database, {
      repositories,
    });

    await expect(service.getRun(userId, parentRunId)).resolves.toMatchObject({
      trust: {
        schemaVersion: 1,
        overallState: 'not_applicable',
        applications: [],
      },
    });
  });

  it('aggregates Combined applications and prioritizes stale over current', async () => {
    const harness = createCombinedRepositories();
    const service = createCoachRunTrustService({} as Database, {
      repositories: harness.repositories,
    });

    await expect(service.getRun(userId, parentRunId)).resolves.toMatchObject({
      trust: {
        schemaVersion: 1,
        overallState: 'stale',
        applications: [
          {
            key: 'effectiveStrength',
            state: 'current',
            sourceEntityType: 'workout_session',
            proposalRevision: 7,
            currentRevision: 7,
          },
          {
            key: 'nutrition',
            state: 'stale',
            sourceEntityType: 'nutrition_target',
            proposalRevision: 4,
            currentRevision: 5,
          },
        ],
      },
    });
    expect(harness.getWithAgents).toHaveBeenCalledWith(parentRunId, userId);
    expect(harness.getWithAgents).toHaveBeenCalledWith(strengthRunId, userId);
    expect(harness.getWithAgents).toHaveBeenCalledWith(nutritionRunId, userId);
  });

  it('does not expose another user run', async () => {
    const harness = createCombinedRepositories();
    const service = createCoachRunTrustService({} as Database, {
      repositories: harness.repositories,
    });

    await expect(
      service.getRun(otherUserId, parentRunId),
    ).rejects.toMatchObject({
      code: 'COACH_RUN_NOT_FOUND',
      statusCode: 404,
    });
  });

  it('fails closed when a Combined child cannot be loaded', async () => {
    const harness = createCombinedRepositories();
    harness.getWithAgents.mockImplementation(async (runId, requestedUserId) => {
      if (requestedUserId !== userId) return null;
      if (runId === nutritionRunId) return null;
      if (runId === parentRunId) return combinedParent();
      if (runId === strengthRunId) return strengthChild();
      return null;
    });
    const service = createCoachRunTrustService({} as Database, {
      repositories: harness.repositories,
    });

    await expect(service.getRun(userId, parentRunId)).resolves.toMatchObject({
      trust: {
        overallState: 'unavailable',
        applications: [
          expect.objectContaining({
            key: 'effectiveStrength',
            state: 'current',
          }),
          expect.objectContaining({ key: 'nutrition', state: 'unavailable' }),
        ],
      },
    });
  });
});
