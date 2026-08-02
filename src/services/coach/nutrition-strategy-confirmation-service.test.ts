import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type {
  CoachRunWithAgents,
  RepositoryLayer,
  UpdateCoachRunInput,
} from '../../repositories/index.js';
import type {
  CoachAgentRunRow,
  CoachRunRow,
} from '../../schema/coach/index.js';
import type { SyncService } from '../sync/index.js';
import { createNutritionTargetConfirmationService } from './nutrition-target-confirmation-service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const deviceId = '22222222-2222-4222-8222-222222222222';
const runId = '33333333-3333-4333-8333-333333333333';
const targetId = '44444444-4444-4444-8444-444444444444';
const now = new Date('2026-07-23T16:00:00.000Z');

const currentTargets = {
  calories: 2_200,
  protein: 170,
  carbs: 250,
  fats: 70,
};

const strategyProposal = {
  schemaVersion: 'nutrition-strategy-v1',
  strategy: 'reduce',
  calorieTarget: 2_200,
  macros: { protein: 160, carbs: 250, fats: 62 },
  adjustmentCadenceDays: 14,
  rationaleCodes: ['goal_energy_delta', 'current_target_continuity'],
  caveatCodes: ['target_requires_confirmation'],
  dataQuality: 'sufficient',
  confidence: 0.82,
  userSummary:
    'Keep calories stable while preserving deterministic protein and fat ranges.',
};

const agentContext = {
  schemaVersion: 1,
  goal: 'fat_loss',
  currentTarget: currentTargets,
  deterministicMetrics: {
    bmrCalories: 1_669,
    tdeeCalories: 2_587,
    goalAdjustedCalories: 2_147,
    permissibleCalories: { min: 2_047, max: 2_247 },
    proteinGrams: { min: 126, max: 168 },
    fatGrams: { min: 42, max: 70 },
  },
  adherence: {
    lookbackDays: 14,
    trackedDays: 10,
    coveragePercent: 71.43,
    averageTrackedCalories: 2_240,
    averageTrackedProtein: 168,
    weightTrendKgPerWeek: null,
  },
  policy: {
    maximumCalorieChange: 150,
    minimumAdjustmentCadenceDays: 7,
    maximumAdjustmentCadenceDays: 21,
  },
};

const strategyResult = (overrides: Record<string, unknown> = {}) => ({
  kind: 'nutrition-strategy-proposal',
  metrics: {},
  agentReadiness: {},
  energyMetrics: {},
  proposal: strategyProposal,
  guardrail: {
    policyVersion: 'nutrition-strategy-guardrail-v1',
    status: 'valid',
    calculatedMacroCalories: 2_198,
    calorieMathMismatch: 2,
    issues: [],
    requiresConfirmation: true,
    approvedForAutomaticApply: false,
  },
  model: {
    provider: 'fixture',
    model: 'fixture-nutrition-model',
    attempts: 1,
    latencyMs: 10,
  },
  requiresConfirmation: true,
  applied: false,
  ...overrides,
});

const contextSnapshot = (
  target: Record<string, unknown> | null = {
    id: targetId,
    revision: 11,
    effectiveFrom: '2026-07-01T00:00:00.000Z',
    effectiveTo: null,
    ...currentTargets,
    fiber: 30,
    waterMl: 3_000,
  },
) => ({
  schemaVersion: 2,
  generatedAt: now.toISOString(),
  userId,
  period: {
    lookbackDays: 14,
    startDate: '2026-07-10',
    endDate: '2026-07-23',
    startInclusive: '2026-07-10T00:00:00.000Z',
    endExclusive: '2026-07-24T00:00:00.000Z',
  },
  fitnessProfile: null,
  target,
  latestWeight: null,
  entries: [],
});

const makeAgentRun = (
  inputSnapshot: Record<string, unknown> = agentContext,
): CoachAgentRunRow => ({
  id: '55555555-5555-4555-8555-555555555555',
  coachRunId: runId,
  userId,
  sequence: 4,
  agentName: 'nutrition-strategy-agent',
  status: 'completed',
  policyVersion: 'nutrition-strategy-v1',
  inputSnapshot,
  output: null,
  error: null,
  startedAt: now,
  completedAt: now,
  createdAt: now,
  updatedAt: now,
});

const recoveredOperation = (
  payloadOverrides: Record<string, unknown> = {},
) => ({
  id: '66666666-6666-4666-8666-666666666666',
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
    calories: 2_200,
    protein: 160,
    carbs: 250,
    fats: 62,
    ...payloadOverrides,
  },
  error: null,
  idempotencyKey: `coach-confirm:${runId}:confirm-strategy`,
  appliedAt: now,
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  updatedBy: userId,
});

const createHarness = (
  options: {
    currentRevision?: bigint;
    existingOperation?: Record<string, unknown> | null;
    targetSnapshot?: Record<string, unknown> | null;
    proposal?: Record<string, unknown>;
    agentInput?: Record<string, unknown>;
    alreadyApplied?: boolean;
  } = {},
) => {
  let run: CoachRunRow = {
    id: runId,
    userId,
    domain: 'nutrition',
    requestType: 'nutrition_strategy_proposal',
    status: 'completed',
    idempotencyKey: null,
    requestData: {},
    contextSnapshot: contextSnapshot(
      options.targetSnapshot === undefined ? undefined : options.targetSnapshot,
    ),
    result: strategyResult({
      ...(options.proposal ? { proposal: options.proposal } : {}),
      ...(options.alreadyApplied
        ? {
            applied: true,
            appliedAt: now.toISOString(),
            appliedRevision: 21,
            confirmationIdempotencyKey: `coach-confirm:${runId}:confirm-strategy`,
          }
        : {}),
    }),
    error: null,
    policyVersions: {},
    requestedAt: now,
    startedAt: now,
    completedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  const agentRuns = [makeAgentRun(options.agentInput ?? agentContext)];
  const getWithAgents = vi.fn(async (): Promise<CoachRunWithAgents> => ({
    run,
    agentRuns,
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
  const getById = vi.fn(async () => ({
    id: targetId,
    userId,
    revision: options.currentRevision ?? 11n,
    deletedAt: null,
    effectiveFrom: new Date('2026-07-01T00:00:00.000Z'),
    effectiveTo: null,
    fiberGrams: 30,
    waterMl: 3_000,
    deviceId,
    updatedBy: userId,
    createdAt: new Date('2026-07-01T00:00:00.000Z'),
    updatedAt: now,
    calories: currentTargets.calories,
    proteinGrams: currentTargets.protein,
    carbsGrams: currentTargets.carbs,
    fatGrams: currentTargets.fats,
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
        id: '66666666-6666-4666-8666-666666666666',
        entityType: 'nutritionTargets',
        entityId: targetId,
        operationType: 'upsert' as const,
        status: 'applied' as const,
        baseRevision: 11,
        revision: 21,
        idempotencyKey: `coach-confirm:${runId}:confirm-strategy`,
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
  const service = createNutritionTargetConfirmationService({} as Database, {
    repositories,
    syncService: { push } as unknown as SyncService,
    now: () => now,
  });

  return { service, push, getById };
};

describe('nutrition strategy confirmation service', () => {
  it('revalidates and applies the structured strategy through SyncService', async () => {
    const harness = createHarness();

    const result = await harness.service.confirm({
      runId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-strategy',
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
            idempotencyKey: `coach-confirm:${runId}:confirm-strategy`,
            payload: expect.objectContaining({
              calories: 2_200,
              protein: 160,
              carbs: 250,
              fats: 62,
              fiber: 30,
              waterMl: 3_000,
            }),
          }),
        ],
      }),
    );
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-strategy-proposal',
        applied: true,
        appliedRevision: 21,
        confirmationIdempotencyKey: `coach-confirm:${runId}:confirm-strategy`,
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
        idempotencyKey: 'confirm-strategy',
      }),
    ).rejects.toMatchObject({ code: 'COACH_TARGET_STALE' });
    expect(harness.push).not.toHaveBeenCalled();
  });

  it('recovers an exact previously applied strategy operation', async () => {
    const harness = createHarness({
      existingOperation: recoveredOperation(),
    });

    const result = await harness.service.confirm({
      runId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-strategy',
    });

    expect(harness.getById).not.toHaveBeenCalled();
    expect(harness.push).not.toHaveBeenCalled();
    expect(result.run.result).toEqual(
      expect.objectContaining({ applied: true, appliedRevision: 21 }),
    );
  });

  it('requires an active target snapshot before applying a strategy', async () => {
    const harness = createHarness({ targetSnapshot: null });

    await expect(
      harness.service.confirm({
        runId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-strategy',
      }),
    ).rejects.toMatchObject({ code: 'COACH_TARGET_UNAVAILABLE' });
    expect(harness.push).not.toHaveBeenCalled();
  });

  it('rejects a strategy whose persisted target context was tampered', async () => {
    const harness = createHarness({
      agentInput: {
        ...agentContext,
        currentTarget: { ...currentTargets, calories: 2_300 },
      },
    });

    await expect(
      harness.service.confirm({
        runId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-strategy',
      }),
    ).rejects.toMatchObject({ code: 'COACH_STRATEGY_CONTEXT_MISMATCH' });
    expect(harness.push).not.toHaveBeenCalled();
  });

  it('reruns guardrails and rejects a tampered out-of-range proposal', async () => {
    const harness = createHarness({
      proposal: {
        ...strategyProposal,
        calorieTarget: 2_500,
        macros: { protein: 100, carbs: 320, fats: 35 },
        adjustmentCadenceDays: 30,
      },
    });

    await expect(
      harness.service.confirm({
        runId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-strategy',
      }),
    ).rejects.toMatchObject({ code: 'COACH_PROPOSAL_REVALIDATION_FAILED' });
    expect(harness.push).not.toHaveBeenCalled();
  });

  it('returns an already applied strategy without another sync operation', async () => {
    const harness = createHarness({ alreadyApplied: true });

    const result = await harness.service.confirm({
      runId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-strategy',
    });

    expect(result.run.result).toEqual(
      expect.objectContaining({ applied: true }),
    );
    expect(harness.getById).not.toHaveBeenCalled();
    expect(harness.push).not.toHaveBeenCalled();
  });
});
