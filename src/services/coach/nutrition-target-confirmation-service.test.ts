import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type {
  CoachRunWithAgents,
  RepositoryLayer,
  UpdateCoachRunInput,
} from '../../repositories/index.js';
import type { CoachRunRow } from '../../schema/coach/index.js';
import type { SyncService } from '../sync/index.js';
import { createNutritionTargetConfirmationService } from './nutrition-target-confirmation-service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const runId = '33333333-3333-4333-8333-333333333333';
const targetId = '44444444-4444-4444-8444-444444444444';
const now = new Date('2026-07-22T16:00:00.000Z');

const proposalResult = (changed = true) => {
  const currentTargets = changed
    ? { calories: 2200, protein: 170, carbs: 250, fats: 70 }
    : { calories: 2200, protein: 170, carbs: 222, fats: 70 };
  const proposedTargets = changed
    ? { calories: 2200, protein: 170, carbs: 222, fats: 70 }
    : currentTargets;
  return {
    kind: 'nutrition-target-proposal',
    proposal: {
      policyVersion: 'nutrition-target-proposal-v1',
      proposalType: 'macro_reconciliation',
      currentTargets,
      proposedTargets,
      changes: {
        calories: 0,
        protein: 0,
        carbs: proposedTargets.carbs - currentTargets.carbs,
        fats: 0,
      },
      currentMacroCalories: changed ? 2310 : 2198,
      proposedMacroCalories: 2198,
      calorieMathMismatchBefore: changed ? -110 : 2,
      calorieMathMismatchAfter: 2,
      changed,
      reason: changed ? 'macro_calorie_mismatch' : 'already_consistent',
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
    targetRevision: 11,
    requiresConfirmation: true,
    applied: false,
  };
};

const recoveredOperation = (
  payloadOverrides: Record<string, unknown> = {},
) => ({
  id: '55555555-5555-4555-8555-555555555555',
  userId,
  deviceId,
  entityType: 'nutritionTargets',
  entityId: targetId,
  operationType: 'upsert',
  status: 'applied',
  baseRevision: 11n,
  revision: 21n,
  payload: {
    schemaVersion: 1,
    id: targetId,
    calories: 2200,
    protein: 170,
    carbs: 222,
    fats: 70,
    ...payloadOverrides,
  },
  error: null,
  idempotencyKey: `coach-confirm:${runId}:confirm-1`,
  appliedAt: now,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  updatedBy: userId,
});

const createHarness = (
  options: {
    changed?: boolean;
    currentRevision?: bigint;
    existingOperation?: Record<string, unknown> | null;
  } = {},
) => {
  let run: CoachRunRow = {
    id: runId,
    userId,
    domain: 'nutrition',
    requestType: 'nutrition_target_proposal',
    status: 'completed',
    idempotencyKey: null,
    requestData: {},
    contextSnapshot: {},
    result: proposalResult(options.changed ?? true),
    error: null,
    policyVersions: {},
    requestedAt: now,
    startedAt: now,
    completedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  const getWithAgents = vi.fn(async (): Promise<CoachRunWithAgents> => ({
    run,
    agentRuns: [],
  }));
  const updateRun = vi.fn(
    async (input: UpdateCoachRunInput): Promise<CoachRunRow> => {
      run = {
        ...run,
        status: input.status,
        ...(input.result === undefined ? {} : { result: input.result }),
        updatedAt: input.updatedAt ?? now,
      };
      return run;
    },
  );
  const currentTargets =
    (options.changed ?? true)
      ? { calories: 2200, proteinGrams: 170, carbsGrams: 250, fatGrams: 70 }
      : { calories: 2200, proteinGrams: 170, carbsGrams: 222, fatGrams: 70 };
  const getById = vi.fn(async () => ({
    id: targetId,
    userId,
    revision: options.currentRevision ?? 11n,
    deletedAt: null,
    effectiveFrom: new Date('2026-07-01T00:00:00.000Z'),
    effectiveTo: null,
    fiberGrams: 30,
    waterMl: 3000,
    deviceId,
    updatedBy: userId,
    createdAt: new Date('2026-07-01T00:00:00.000Z'),
    updatedAt: now,
    ...currentTargets,
  }));
  const repositories = {
    coachRuns: { getWithAgents, updateRun },
    nutritionTargets: { getById },
    sync: {
      findOperationByIdempotencyKey: vi.fn(
        async () => options.existingOperation ?? null,
      ),
      getLatestRevisionValue: vi.fn(async () => 20),
    },
  } as unknown as RepositoryLayer;
  const push = vi.fn(async () => ({
    revision: 21,
    appliedOperations: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        entityType: 'nutritionTargets',
        entityId: targetId,
        operationType: 'upsert' as const,
        status: 'applied' as const,
        baseRevision: 11,
        revision: 21,
        idempotencyKey: `coach-confirm:${runId}:confirm-1`,
        payload: {},
        error: null,
        appliedAt: now.toISOString(),
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ],
    conflicts: [],
    duplicateIdempotencyKeys: [],
    serverTimestamp: now.toISOString(),
  }));
  const syncService = { push } as unknown as SyncService;
  const service = createNutritionTargetConfirmationService({} as Database, {
    repositories,
    syncService,
    now: () => now,
  });

  return { service, push, getById };
};

describe('nutrition target confirmation service', () => {
  it('revalidates and applies the proposal through sync', async () => {
    const harness = createHarness();

    const result = await harness.service.confirm({
      runId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-1',
    });

    expect(harness.push).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({
        deviceId,
        clientRevision: 20,
        operations: [
          expect.objectContaining({
            entityType: 'nutritionTargets',
            entityId: targetId,
            baseRevision: 11,
            idempotencyKey: `coach-confirm:${runId}:confirm-1`,
            payload: expect.objectContaining({
              calories: 2200,
              protein: 170,
              carbs: 222,
              fats: 70,
            }),
          }),
        ],
      }),
    );
    expect(result.run.result).toEqual(
      expect.objectContaining({
        applied: true,
        appliedRevision: 21,
        confirmationIdempotencyKey: `coach-confirm:${runId}:confirm-1`,
      }),
    );
  });

  it('rejects confirmation when the target revision changed', async () => {
    const harness = createHarness({ currentRevision: 12n });

    await expect(
      harness.service.confirm({
        runId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-1',
      }),
    ).rejects.toMatchObject({ code: 'COACH_TARGET_STALE' });
    expect(harness.push).not.toHaveBeenCalled();
  });

  it('marks an already consistent proposal without creating a sync operation', async () => {
    const harness = createHarness({ changed: false });

    const result = await harness.service.confirm({
      runId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-1',
    });

    expect(harness.push).not.toHaveBeenCalled();
    expect(result.run.result).toEqual(
      expect.objectContaining({ applied: true, appliedRevision: 11 }),
    );
  });

  it('recovers when the exact sync operation already succeeded before the run was marked', async () => {
    const harness = createHarness({ existingOperation: recoveredOperation() });

    const result = await harness.service.confirm({
      runId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-1',
    });

    expect(harness.getById).not.toHaveBeenCalled();
    expect(harness.push).not.toHaveBeenCalled();
    expect(result.run.result).toEqual(
      expect.objectContaining({ applied: true, appliedRevision: 21 }),
    );
  });

  it('rejects a pre-created confirmation key with a different payload', async () => {
    const harness = createHarness({
      existingOperation: recoveredOperation({ carbs: 300 }),
    });

    await expect(
      harness.service.confirm({
        runId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-1',
      }),
    ).rejects.toMatchObject({
      code: 'COACH_CONFIRMATION_IDEMPOTENCY_CONFLICT',
    });
    expect(harness.getById).not.toHaveBeenCalled();
    expect(harness.push).not.toHaveBeenCalled();
  });
});
