import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';
import type { CoachRunRow } from '../../schema/coach/index.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import type { SyncService } from '../sync/index.js';
import { createNutritionTargetConfirmationService } from './nutrition-target-confirmation-service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const runId = '33333333-3333-4333-8333-333333333333';
const targetId = '44444444-4444-4444-8444-444444444444';
const timestamp = new Date('2026-07-25T12:00:00.000Z');
const before = { calories: 2200, protein: 170, carbs: 250, fats: 70 };
const after = { calories: 2200, protein: 170, carbs: 222, fats: 70 };

const makeRun = (): CoachRunWithAgents => ({
  run: {
    id: runId,
    userId,
    domain: 'nutrition',
    requestType: 'nutrition_target_proposal',
    status: 'completed',
    idempotencyKey: null,
    requestData: {},
    contextSnapshot: {},
    result: {
      kind: 'nutrition-target-proposal',
      proposal: {
        policyVersion: 'nutrition-target-proposal-v1',
        proposalType: 'macro_reconciliation',
        currentTargets: before,
        proposedTargets: after,
        changes: { calories: 0, protein: 0, carbs: -28, fats: 0 },
        currentMacroCalories: 2310,
        proposedMacroCalories: 2198,
        calorieMathMismatchBefore: 110,
        calorieMathMismatchAfter: -2,
        changed: true,
        reason: 'macro_calorie_mismatch',
        requiresConfirmation: true,
      },
      guardrail: {
        policyVersion: 'nutrition-target-guardrail-v1',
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

const targetRow = {
  id: targetId,
  userId,
  revision: 4n,
  calories: before.calories,
  proteinGrams: before.protein,
  carbsGrams: before.carbs,
  fatGrams: before.fats,
  fiberGrams: null,
  waterMl: null,
  effectiveFrom: new Date('2026-07-01T00:00:00.000Z'),
  createdAt: new Date('2026-07-01T00:00:00.000Z'),
  deletedAt: null,
};

const makeAppliedOperation = (idempotencyKey: string): SyncOperationRow => ({
  id: '55555555-5555-4555-8555-555555555555',
  userId,
  deviceId,
  idempotencyKey,
  entityType: 'nutritionTargets',
  entityId: targetId,
  operationType: 'upsert',
  status: 'applied',
  baseRevision: 4n,
  revision: 11n,
  payload: {
    id: targetId,
    calories: after.calories,
    protein: after.protein,
    carbs: after.carbs,
    fats: after.fats,
  },
  error: null,
  appliedAt: timestamp,
  deletedAt: null,
  updatedBy: userId,
  createdAt: timestamp,
  updatedAt: timestamp,
});

const createHarness = (existingOperation: SyncOperationRow | null = null) => {
  let run = makeRun();
  const getWithAgents = vi.fn(async () => run);
  const updateRun = vi.fn(
    async (input: {
      result?: Record<string, unknown> | null;
      updatedAt?: Date;
    }) => {
      run = {
        ...run,
        run: {
          ...run.run,
          ...(input.result === undefined ? {} : { result: input.result }),
          updatedAt: input.updatedAt ?? run.run.updatedAt,
        },
      };
      return run.run as CoachRunRow;
    },
  );
  const repositories = {
    coachRuns: { getWithAgents, updateRun },
    nutritionTargets: { getById: vi.fn(async () => targetRow) },
    sync: {
      findOperationByIdempotencyKey: vi.fn(async () => existingOperation),
      getLatestRevisionValue: vi.fn(async () => 10),
    },
  } as unknown as RepositoryLayer;
  return { repositories };
};

const expectedSummary = {
  schemaVersion: 1,
  kind: 'nutrition_targets',
  before,
  after,
  rationaleCodes: ['macro_calorie_mismatch'],
  policyReferences: [
    'nutrition-target-proposal-v1',
    'nutrition-target-guardrail-v1',
  ],
};

describe('Nutrition applied change confirmation', () => {
  it('persists before-after values and deterministic rationale after sync', async () => {
    const harness = createHarness();
    const push = vi.fn(
      async (_userId: string, request: Parameters<SyncService['push']>[1]) => ({
        revision: 11,
        appliedOperations: [
          {
            id: 'operation-id',
            idempotencyKey: request.operations[0]!.idempotencyKey,
            entityType: 'nutritionTargets',
            entityId: targetId,
            operationType: 'upsert',
            status: 'applied' as const,
            baseRevision: 4,
            revision: 11,
            payload: request.operations[0]!.payload,
            error: null,
            appliedAt: timestamp.toISOString(),
            createdAt: timestamp.toISOString(),
            updatedAt: timestamp.toISOString(),
          },
        ],
        conflicts: [],
        duplicateIdempotencyKeys: [],
        serverTimestamp: timestamp.toISOString(),
      }),
    );
    const service = createNutritionTargetConfirmationService({} as Database, {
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
    expect(result.run.result).toEqual(
      expect.objectContaining({
        applied: true,
        appliedRevision: 11,
        changeSummary: expectedSummary,
      }),
    );
  });

  it('recovers the same summary without repeating an applied mutation', async () => {
    const confirmationKey = `coach-confirm:${runId}:confirm-2`;
    const harness = createHarness(makeAppliedOperation(confirmationKey));
    const push = vi.fn();
    const service = createNutritionTargetConfirmationService({} as Database, {
      repositories: harness.repositories,
      syncService: { push } as unknown as SyncService,
      now: () => timestamp,
    });

    const result = await service.confirm({
      runId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-2',
    });

    expect(push).not.toHaveBeenCalled();
    expect(result.run.result).toEqual(
      expect.objectContaining({
        applied: true,
        appliedRevision: 11,
        confirmationIdempotencyKey: confirmationKey,
        changeSummary: expectedSummary,
      }),
    );
  });
});
