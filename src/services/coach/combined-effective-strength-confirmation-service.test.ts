import { createHash } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';
import type { CoachRunRow } from '../../schema/coach/index.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import type { SyncService } from '../sync/index.js';
import { createCombinedEffectiveStrengthConfirmationService } from './combined-effective-strength-confirmation-service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const parentRunId = '33333333-3333-4333-8333-333333333333';
const strengthRunId = '44444444-4444-4444-8444-444444444444';
const nutritionRunId = '55555555-5555-4555-8555-555555555555';
const safetyRunId = '66666666-6666-4666-8666-666666666666';
const sessionId = '77777777-7777-4777-8777-777777777777';
const setId = '88888888-8888-4888-8888-888888888888';
const targetId = '99999999-9999-4999-8999-999999999999';
const limitationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const timestamp = new Date('2026-07-24T12:00:00.000Z');
const sourceRevision = 7;

const stableUuid = (value: string): string => {
  const bytes = createHash('sha256').update(value).digest().subarray(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};

const templateId = stableUuid(
  `coach-combined-effective-strength-template:${parentRunId}`,
);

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

const makeRun = (input: {
  id: string;
  domain: CoachRunRow['domain'];
  requestType: CoachRunRow['requestType'];
  status?: CoachRunRow['status'];
  contextSnapshot?: Record<string, unknown>;
  result: Record<string, unknown>;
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
    result: input.result,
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

const strengthChild = () =>
  makeRun({
    id: strengthRunId,
    domain: 'strength',
    requestType: 'next_workout_proposal',
    contextSnapshot: {
      schemaVersion: 1,
      sessions: [
        {
          id: sessionId,
          revision: sourceRevision,
          workoutId: 'push-a',
          workoutTitle: 'Push A',
          startedAt: '2026-07-24T10:00:00.000Z',
          finishedAt: '2026-07-24T11:00:00.000Z',
          durationMinutes: 60,
          notes: null,
          sets: [sourceSet],
        },
      ],
    },
    result: {
      kind: 'strength-next-workout-proposal',
      proposal: {
        sourceSessionId: sessionId,
        sets: [
          {
            sourceSetId: setId,
            exerciseId: 'bench-press',
            exerciseName: 'Bench Press',
            weight: 80,
            reps: 8,
            targetRpe: 8,
            adjustment: 'maintain',
          },
        ],
      },
      guardrail: { status: 'valid', proposedTonnage: 640, issues: [] },
    },
  });

const nutritionChild = () =>
  makeRun({
    id: nutritionRunId,
    domain: 'nutrition',
    requestType: 'nutrition_target_proposal',
    result: {
      kind: 'nutrition-target-proposal',
      proposal: {
        currentTargets: { calories: 2400, protein: 160, carbs: 280, fats: 70 },
        proposedTargets: { calories: 2500, protein: 165, carbs: 295, fats: 72 },
        changed: true,
        requiresConfirmation: true,
      },
      guardrail: {
        status: 'valid',
        issues: [],
        requiresConfirmation: true,
        approvedForAutomaticApply: false,
      },
      targetId,
      targetRevision: 4,
      requiresConfirmation: true,
      applied: false,
    },
  });

const safetyChild = (avoidMovement = false) =>
  makeRun({
    id: safetyRunId,
    domain: 'safety_recovery',
    requestType: 'safety_recovery_review',
    result: {
      kind: 'safety-recovery-review',
      readiness: {
        status: 'modify',
        recommendedLoadMultiplier: avoidMovement ? 1 : 0.8,
        restrictions: [
          {
            limitationId,
            bodyRegion: 'shoulder',
            side: 'left',
            severity: 'moderate',
            action: avoidMovement ? 'avoid_movement' : 'reduce_load',
            movementPatterns: avoidMovement ? ['horizontal_push'] : [],
            maximumLoadMultiplier: avoidMovement ? 0 : 0.8,
          },
        ],
        issues: [{}],
        approvedForAutomaticApply: false,
      },
    },
  });

const parentRun = (): CoachRunWithAgents =>
  makeRun({
    id: parentRunId,
    domain: 'combined',
    requestType: 'combined_proposal_review',
    result: {
      kind: 'combined-coach-proposal-review',
      review: {
        policyVersion: 'combined-coach-proposal-v2',
        automaticApplication: false,
      },
      childRunIds: {
        strength: strengthRunId,
        nutrition: nutritionRunId,
        safety: safetyRunId,
      },
    },
  });

const makeAppliedOperation = (input: {
  idempotencyKey: string;
  entityId?: string;
  weight?: number;
}): SyncOperationRow => ({
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  userId,
  deviceId,
  idempotencyKey: input.idempotencyKey,
  entityType: 'workouts',
  entityId: input.entityId ?? templateId,
  operationType: 'upsert',
  status: 'applied',
  baseRevision: 0n,
  revision: 11n,
  payload: {
    coachMetadata: {
      runId: parentRunId,
      sourceSessionId: sessionId,
      sourceSessionRevision: sourceRevision,
    },
    prescription: [
      {
        sourceSetId: setId,
        exerciseId: 'bench-press',
        exerciseName: 'Bench Press',
        weight: input.weight ?? 64,
        reps: 8,
        targetRpe: 8,
        adjustment: 'decrease',
      },
    ],
  },
  error: null,
  appliedAt: timestamp,
  deletedAt: null,
  updatedBy: userId,
  createdAt: timestamp,
  updatedAt: timestamp,
});

const createHarness = (
  input: {
    avoidMovement?: boolean;
    existingOperation?: SyncOperationRow | null;
    currentSourceRevision?: bigint;
  } = {},
) => {
  let parent = parentRun();
  const runs = new Map<string, CoachRunWithAgents>([
    [parentRunId, parent],
    [strengthRunId, strengthChild()],
    [nutritionRunId, nutritionChild()],
    [safetyRunId, safetyChild(input.avoidMovement)],
  ]);
  const getWithAgents = vi.fn(async (id: string, requestedUserId: string) =>
    requestedUserId === userId ? (runs.get(id) ?? null) : null,
  );
  const updateRun = vi.fn(
    async (update: {
      id: string;
      result?: Record<string, unknown> | null;
      updatedAt?: Date;
    }): Promise<CoachRunRow> => {
      if (update.id !== parentRunId) throw new Error('Unexpected run update');
      parent = {
        run: {
          ...parent.run,
          ...(update.result === undefined ? {} : { result: update.result }),
          updatedAt: update.updatedAt ?? parent.run.updatedAt,
        },
        agentRuns: parent.agentRuns,
      };
      runs.set(parentRunId, parent);
      return parent.run;
    },
  );
  const getCompletedSessionById = vi.fn(async () => ({
    id: sessionId,
    revision: input.currentSourceRevision ?? BigInt(sourceRevision),
    startedAt: new Date('2026-07-24T10:00:00.000Z'),
    endedAt: new Date('2026-07-24T11:00:00.000Z'),
    durationMinutes: 60,
    notes: null,
    sessionData: { workoutTitle: 'Push A' },
  }));
  const repositories = {
    coachRuns: { getWithAgents, updateRun },
    sync: {
      findOperationByIdempotencyKey: vi.fn(
        async () => input.existingOperation ?? null,
      ),
      getLatestRevisionValue: vi.fn(async () => 10),
    },
    strengthContext: {
      getCompletedSessionById,
      listSetsForSessions: vi.fn(async () => [
        { ...sourceSet, workoutSessionId: sessionId },
      ]),
    },
    workoutTemplates: { getById: vi.fn(async () => null) },
  } as unknown as RepositoryLayer;
  return { repositories, getCompletedSessionById };
};

const makeSyncService = () => {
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
            status: 'applied' as const,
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
  return { push, syncService: { push } as unknown as SyncService };
};

describe('Combined effective Strength confirmation service', () => {
  it('creates a revisioned template and immutable application provenance', async () => {
    const harness = createHarness();
    const sync = makeSyncService();
    const service = createCombinedEffectiveStrengthConfirmationService(
      {} as Database,
      {
        repositories: harness.repositories,
        syncService: sync.syncService,
        now: () => timestamp,
      },
    );

    const result = await service.confirm({
      runId: parentRunId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-1',
    });

    expect(sync.push).toHaveBeenCalledTimes(1);
    expect(sync.push.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        operations: [
          expect.objectContaining({
            entityType: 'workouts',
            entityId: templateId,
            baseRevision: 0,
            payload: expect.objectContaining({
              title: 'Combined Strength · deload',
              coachMetadata: expect.objectContaining({
                runId: parentRunId,
                sourceSessionId: sessionId,
                sourceSessionRevision: sourceRevision,
                strategy: 'deload',
              }),
            }),
          }),
        ],
      }),
    );
    expect(result.run.result).toEqual(
      expect.objectContaining({
        applications: {
          effectiveStrength: expect.objectContaining({
            applied: true,
            appliedRevision: 11,
            templateId,
            policyVersion: 'combined-effective-strength-v1',
            provenance: {
              schemaVersion: 1,
              sourceFingerprint: expect.stringMatching(/^sha256:[a-f0-9]{64}$/),
              sources: [
                {
                  entityType: 'workout_session',
                  entityId: sessionId,
                  revision: sourceRevision,
                },
              ],
              appliedEntity: {
                entityType: 'workout_template',
                entityId: templateId,
                revision: 11,
              },
            },
          }),
        },
      }),
    );
  });

  it('fails closed when the latest Safety child adds an unresolved movement restriction', async () => {
    const harness = createHarness({ avoidMovement: true });
    const sync = makeSyncService();
    const service = createCombinedEffectiveStrengthConfirmationService(
      {} as Database,
      {
        repositories: harness.repositories,
        syncService: sync.syncService,
        now: () => timestamp,
      },
    );

    await expect(
      service.confirm({
        runId: parentRunId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-2',
      }),
    ).rejects.toMatchObject({
      code: 'COACH_COMBINED_EFFECTIVE_STRENGTH_UNAVAILABLE',
    });
    expect(sync.push).not.toHaveBeenCalled();
  });

  it('recovers a matching applied operation without source recheck or second push', async () => {
    const confirmationKey = `coach-combined-strength-confirm:${parentRunId}:confirm-3`;
    const harness = createHarness({
      existingOperation: makeAppliedOperation({
        idempotencyKey: confirmationKey,
      }),
      currentSourceRevision: 8n,
    });
    const sync = makeSyncService();
    const service = createCombinedEffectiveStrengthConfirmationService(
      {} as Database,
      {
        repositories: harness.repositories,
        syncService: sync.syncService,
        now: () => timestamp,
      },
    );

    const result = await service.confirm({
      runId: parentRunId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-3',
    });

    expect(sync.push).not.toHaveBeenCalled();
    expect(harness.getCompletedSessionById).not.toHaveBeenCalled();
    expect(result.run.result).toEqual(
      expect.objectContaining({
        applications: {
          effectiveStrength: expect.objectContaining({
            applied: true,
            appliedRevision: 11,
            confirmationIdempotencyKey: confirmationKey,
            provenance: expect.objectContaining({
              sources: [expect.objectContaining({ revision: sourceRevision })],
            }),
          }),
        },
      }),
    );
  });

  it('rejects a mismatched applied operation for the same idempotency key', async () => {
    const confirmationKey = `coach-combined-strength-confirm:${parentRunId}:confirm-4`;
    const harness = createHarness({
      existingOperation: makeAppliedOperation({
        idempotencyKey: confirmationKey,
        weight: 65,
      }),
    });
    const sync = makeSyncService();
    const service = createCombinedEffectiveStrengthConfirmationService(
      {} as Database,
      {
        repositories: harness.repositories,
        syncService: sync.syncService,
        now: () => timestamp,
      },
    );

    await expect(
      service.confirm({
        runId: parentRunId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-4',
      }),
    ).rejects.toMatchObject({
      code: 'COACH_CONFIRMATION_IDEMPOTENCY_CONFLICT',
    });
    expect(sync.push).not.toHaveBeenCalled();
  });
});
