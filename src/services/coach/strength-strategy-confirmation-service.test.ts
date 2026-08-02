import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type { RepositoryLayer } from '../../repositories/index.js';
import type {
  CoachAgentRunRow,
  CoachRunRow,
} from '../../schema/coach/index.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import type { SyncService } from '../sync/index.js';
import { createStrengthStrategyConfirmationService } from './strength-strategy-confirmation-service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const runId = '33333333-3333-4333-8333-333333333333';
const sessionId = '44444444-4444-4444-8444-444444444444';
const setId = '55555555-5555-4555-8555-555555555555';
const agentRunId = '66666666-6666-4666-8666-666666666666';
const templateId = '84f4f793-bd50-5f0d-881b-2f7caf0679fb';
const timestamp = new Date('2026-07-23T12:00:00.000Z');

const proposal = {
  schemaVersion: 'strength-strategy-v1' as const,
  sourceSessionId: sessionId,
  strategy: 'progress' as const,
  sets: [
    {
      sourceSetId: setId,
      exerciseId: 'bench-press',
      exerciseName: 'Bench Press',
      weight: 82.5,
      reps: 8,
      targetRpe: 8 as const,
      adjustment: 'increase' as const,
      rationaleCode: 'low_recorded_rpe' as const,
    },
  ],
  rationaleCodes: ['primary_session_continuity' as const],
  caveatCodes: ['requires_confirmation' as const],
  dataQuality: 'sufficient' as const,
  confidence: 0.84,
  userSummary: 'Progress one set within deterministic limits.',
};

const context = {
  schemaVersion: 1 as const,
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
        actualRpe: 7.5 as const,
      },
    ],
  },
  deterministicMetrics: {
    previousTonnage: 640,
    completedSets: 1,
    totalReps: 8,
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
  },
  policy: {
    allowedExerciseIds: ['bench-press'],
    maximumVolumeIncreasePercent: 15,
    maximumWeightIncreasePercent: 5,
    maximumWeightDecreasePercent: 10,
    maximumRepsDelta: 2,
    minimumTargetRpe: 6 as const,
    maximumTargetRpe: 10 as const,
  },
};

const makeRun = (): CoachRunRow => ({
  id: runId,
  userId,
  domain: 'strength',
  requestType: 'strength_strategy_proposal',
  status: 'completed',
  idempotencyKey: null,
  requestData: {},
  contextSnapshot: {},
  result: {
    kind: 'strength-strategy-proposal',
    proposal,
    guardrail: {
      policyVersion: 'strength-strategy-guardrail-v1',
      status: 'valid',
      requiresConfirmation: true,
      approvedForAutomaticApply: false,
    },
    requiresConfirmation: true,
    applied: false,
  },
  error: null,
  policyVersions: {},
  requestedAt: timestamp,
  startedAt: timestamp,
  completedAt: timestamp,
  createdAt: timestamp,
  updatedAt: timestamp,
});

const agentRun: CoachAgentRunRow = {
  id: agentRunId,
  coachRunId: runId,
  userId,
  sequence: 3,
  agentName: 'strength-strategy-agent',
  status: 'completed',
  policyVersion: 'strength-strategy-v1',
  inputSnapshot: context,
  output: null,
  error: null,
  startedAt: timestamp,
  completedAt: timestamp,
  createdAt: timestamp,
  updatedAt: timestamp,
};

const createHarness = (
  existingOperation: SyncOperationRow | null = null,
  currentSourceRevision = 7n,
) => {
  let run = makeRun();
  const getWithAgents = vi.fn(async () => ({ run, agentRuns: [agentRun] }));
  const updateRun = vi.fn(
    async (input: {
      result?: Record<string, unknown> | null;
      updatedAt?: Date;
    }) => {
      run = {
        ...run,
        ...(input.result === undefined ? {} : { result: input.result }),
        updatedAt: input.updatedAt ?? run.updatedAt,
      };
      return run;
    },
  );
  const getCompletedSessionById = vi.fn(
    async (requestedUserId: string, requestedSessionId: string) =>
      requestedUserId === userId && requestedSessionId === sessionId
        ? {
            id: sessionId,
            revision: currentSourceRevision,
            startedAt: new Date('2026-07-23T10:00:00.000Z'),
            endedAt: new Date('2026-07-23T11:00:00.000Z'),
            durationMinutes: 60,
            notes: null,
            sessionData: { workoutTitle: 'Upper body' },
          }
        : null,
  );
  const repositories = {
    coachRuns: { getWithAgents, updateRun },
    sync: {
      findOperationByIdempotencyKey: vi.fn(async () => existingOperation),
      getLatestRevisionValue: vi.fn(async () => 10),
    },
    strengthContext: {
      getCompletedSessionById,
      listSetsForSessions: vi.fn(async () => []),
    },
    workoutTemplates: {
      getById: vi.fn(async () => null),
    },
  } as unknown as RepositoryLayer;
  return { repositories, updateRun, getCompletedSessionById };
};

const makeAppliedOperation = (input: {
  idempotencyKey: string;
  entityId: string;
  payload: Record<string, unknown>;
  revision?: bigint;
}): SyncOperationRow => ({
  id: '77777777-7777-4777-8777-777777777777',
  userId,
  deviceId,
  idempotencyKey: input.idempotencyKey,
  entityType: 'workouts',
  entityId: input.entityId,
  operationType: 'upsert',
  status: 'applied',
  baseRevision: 0n,
  revision: input.revision ?? 11n,
  payload: input.payload,
  error: null,
  appliedAt: timestamp,
  deletedAt: null,
  updatedBy: userId,
  createdAt: timestamp,
  updatedAt: timestamp,
});

const matchingRecoveryPayload = (): Record<string, unknown> => ({
  coachMetadata: { runId, sourceSessionRevision: 7 },
  prescription: proposal.sets.map((set) => ({ ...set })),
});

describe('Strength Strategy confirmation service', () => {
  it('creates a revisioned template and records source-to-entity provenance', async () => {
    const harness = createHarness();
    const push = vi.fn(
      async (_userId: string, request: Parameters<SyncService['push']>[1]) => {
        const operation = request.operations[0]!;
        return {
          revision: 11,
          appliedOperations: [
            {
              id: 'operation-id',
              idempotencyKey: operation.idempotencyKey,
              entityType: operation.entityType,
              entityId: operation.entityId,
              operationType: operation.operationType,
              status: 'applied',
              baseRevision: operation.baseRevision,
              revision: 11,
              payload: operation.payload,
              error: null,
              appliedAt: timestamp.toISOString(),
              createdAt: timestamp.toISOString(),
              updatedAt: timestamp.toISOString(),
            },
          ],
          conflicts: [],
          duplicateIdempotencyKeys: [],
          serverTimestamp: timestamp.toISOString(),
        };
      },
    );
    const service = createStrengthStrategyConfirmationService({} as Database, {
      repositories: harness.repositories,
      syncService: { push } as unknown as SyncService,
      now: () => timestamp,
    });

    const result = await service.confirm({
      runId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-1',
    });

    expect(push).toHaveBeenCalledTimes(1);
    const request = push.mock.calls[0]?.[1];
    expect(request).toEqual(
      expect.objectContaining({
        deviceId,
        clientRevision: 10,
        operations: [
          expect.objectContaining({
            entityType: 'workouts',
            entityId: templateId,
            operationType: 'upsert',
            baseRevision: 0,
            idempotencyKey: `coach-strength-confirm:${runId}:confirm-1`,
            payload: expect.objectContaining({
              schemaVersion: 1,
              title: 'Upper body · progress',
              duration: '60 min',
              coachMetadata: expect.objectContaining({
                runId,
                sourceSessionId: sessionId,
                sourceSessionRevision: 7,
                strategy: 'progress',
              }),
            }),
          }),
        ],
      }),
    );
    expect(result.run.result).toEqual(
      expect.objectContaining({
        applied: true,
        appliedRevision: 11,
        templateId,
        confirmationIdempotencyKey: `coach-strength-confirm:${runId}:confirm-1`,
        provenance: {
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
            revision: 11,
          },
        },
      }),
    );
  });

  it('rejects a changed source revision before any sync write', async () => {
    const harness = createHarness(null, 8n);
    const push = vi.fn();
    const service = createStrengthStrategyConfirmationService({} as Database, {
      repositories: harness.repositories,
      syncService: { push } as unknown as SyncService,
      now: () => timestamp,
    });

    await expect(
      service.confirm({
        runId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-stale',
      }),
    ).rejects.toMatchObject({
      code: 'COACH_SOURCE_SESSION_STALE',
      details: { proposalRevision: 7, currentRevision: 8 },
    });
    expect(push).not.toHaveBeenCalled();
  });

  it('rejects a persisted proposal that no longer passes deterministic validation', async () => {
    const harness = createHarness();
    const invalidRun = await harness.repositories.coachRuns.getWithAgents(
      runId,
      userId,
    );
    if (!invalidRun || !invalidRun.run.result)
      throw new Error('Missing run fixture');
    const persistedProposal = invalidRun.run.result.proposal as typeof proposal;
    persistedProposal.sets[0] = { ...persistedProposal.sets[0]!, weight: 100 };
    const service = createStrengthStrategyConfirmationService({} as Database, {
      repositories: harness.repositories,
      syncService: { push: vi.fn() } as unknown as SyncService,
      now: () => timestamp,
    });

    await expect(
      service.confirm({ runId, userId, deviceId, idempotencyKey: 'confirm-2' }),
    ).rejects.toMatchObject({ code: 'COACH_PROPOSAL_REVALIDATION_FAILED' });
  });

  it('recovers a matching applied operation without a second push', async () => {
    const confirmationKey = `coach-strength-confirm:${runId}:confirm-3`;
    const existing = makeAppliedOperation({
      idempotencyKey: confirmationKey,
      entityId: templateId,
      payload: matchingRecoveryPayload(),
    });
    const harness = createHarness(existing, 8n);
    const push = vi.fn();
    const service = createStrengthStrategyConfirmationService({} as Database, {
      repositories: harness.repositories,
      syncService: { push } as unknown as SyncService,
      now: () => timestamp,
    });

    const result = await service.confirm({
      runId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-3',
    });

    expect(push).not.toHaveBeenCalled();
    expect(harness.getCompletedSessionById).not.toHaveBeenCalled();
    expect(result.run.result).toEqual(
      expect.objectContaining({
        applied: true,
        appliedRevision: 11,
        templateId,
        confirmationIdempotencyKey: confirmationKey,
        provenance: expect.objectContaining({
          sources: [expect.objectContaining({ revision: 7 })],
        }),
      }),
    );
  });

  it('rejects a mismatched already-applied operation without a second push', async () => {
    const confirmationKey = `coach-strength-confirm:${runId}:confirm-4`;
    const existing = makeAppliedOperation({
      idempotencyKey: confirmationKey,
      entityId: '88888888-8888-4888-8888-888888888888',
      payload: matchingRecoveryPayload(),
    });
    const harness = createHarness(existing);
    const push = vi.fn();
    const service = createStrengthStrategyConfirmationService({} as Database, {
      repositories: harness.repositories,
      syncService: { push } as unknown as SyncService,
      now: () => timestamp,
    });

    await expect(
      service.confirm({ runId, userId, deviceId, idempotencyKey: 'confirm-4' }),
    ).rejects.toMatchObject({
      code: 'COACH_CONFIRMATION_IDEMPOTENCY_CONFLICT',
    });
    expect(push).not.toHaveBeenCalled();
  });
});
