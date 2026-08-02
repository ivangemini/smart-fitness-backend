import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type {
  CoachRunWithAgents,
  CreateCoachAgentRunInput,
  CreateCoachRunInput,
  RepositoryLayer,
  UpdateCoachAgentRunInput,
  UpdateCoachRunInput,
} from '../../repositories/index.js';
import type {
  CoachAgentRunRow,
  CoachRunRow,
} from '../../schema/coach/index.js';
import { createNutritionCoachOrchestrator } from './nutrition-coach-orchestrator.js';

const userId = '11111111-1111-4111-8111-111111111111';
const runId = '22222222-2222-4222-8222-222222222222';
const baseTime = new Date('2026-07-22T12:00:00.000Z');

type TargetOverrides = Partial<{
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
}>;

const createHarness = (
  trackedDays: number,
  targetAvailable = true,
  targetOverrides: TargetOverrides = {},
  fitnessProfileAvailable = false,
) => {
  let run: CoachRunRow | null = null;
  let agentRuns: CoachAgentRunRow[] = [];

  const createRun = vi.fn(
    async (input: CreateCoachRunInput): Promise<CoachRunRow> => {
      run = {
        id: runId,
        userId: input.userId,
        domain: input.domain,
        requestType: input.requestType,
        status: 'queued',
        idempotencyKey: input.idempotencyKey ?? null,
        requestData: input.requestData,
        contextSnapshot: null,
        result: null,
        error: null,
        policyVersions: input.policyVersions,
        requestedAt: input.requestedAt ?? baseTime,
        startedAt: null,
        completedAt: null,
        createdAt: input.requestedAt ?? baseTime,
        updatedAt: input.requestedAt ?? baseTime,
      };
      return run;
    },
  );

  const updateRun = vi.fn(
    async (input: UpdateCoachRunInput): Promise<CoachRunRow> => {
      if (!run) throw new Error('Run was not created');
      run = {
        ...run,
        status: input.status,
        ...(input.contextSnapshot === undefined
          ? {}
          : { contextSnapshot: input.contextSnapshot }),
        ...(input.result === undefined ? {} : { result: input.result }),
        ...(input.error === undefined ? {} : { error: input.error }),
        ...(input.startedAt === undefined
          ? {}
          : { startedAt: input.startedAt }),
        ...(input.completedAt === undefined
          ? {}
          : { completedAt: input.completedAt }),
        updatedAt: input.updatedAt ?? baseTime,
      };
      return run;
    },
  );

  const createAgentRun = vi.fn(
    async (input: CreateCoachAgentRunInput): Promise<CoachAgentRunRow> => {
      const row: CoachAgentRunRow = {
        id: `33333333-3333-4333-8333-${String(input.sequence).padStart(12, '0')}`,
        coachRunId: input.coachRunId,
        userId: input.userId,
        sequence: input.sequence,
        agentName: input.agentName,
        status: input.status,
        policyVersion: input.policyVersion ?? null,
        inputSnapshot: input.inputSnapshot,
        output: null,
        error: null,
        startedAt: input.startedAt ?? null,
        completedAt: null,
        createdAt: input.startedAt ?? baseTime,
        updatedAt: input.startedAt ?? baseTime,
      };
      agentRuns.push(row);
      return row;
    },
  );

  const updateAgentRun = vi.fn(
    async (input: UpdateCoachAgentRunInput): Promise<CoachAgentRunRow> => {
      const existing = agentRuns.find((agentRun) => agentRun.id === input.id);
      if (!existing) throw new Error('Agent run was not created');
      const updated: CoachAgentRunRow = {
        ...existing,
        status: input.status,
        ...(input.output === undefined ? {} : { output: input.output }),
        ...(input.error === undefined ? {} : { error: input.error }),
        ...(input.completedAt === undefined
          ? {}
          : { completedAt: input.completedAt }),
        updatedAt: input.updatedAt ?? baseTime,
      };
      agentRuns = agentRuns.map((agentRun) =>
        agentRun.id === updated.id ? updated : agentRun,
      );
      return updated;
    },
  );

  const getWithAgents = vi.fn(async (): Promise<CoachRunWithAgents | null> =>
    run
      ? {
          run,
          agentRuns: [...agentRuns].sort(
            (left, right) => left.sequence - right.sequence,
          ),
        }
      : null,
  );

  const entries = Array.from({ length: trackedDays }, (_, index) => ({
    id: `44444444-4444-4444-8444-${String(index + 1).padStart(12, '0')}`,
    name: `Day ${index + 1}`,
    brandName: null,
    source: 'manual',
    consumedAt: new Date(Date.UTC(2026, 6, 20 + index, 12)),
    mealType: 'lunch',
    quantity: 1,
    unit: 'serving',
    calories: 2_200,
    proteinGrams: 170,
    carbsGrams: 250,
    fatGrams: 70,
  }));

  const repositories = {
    coachRuns: {
      createRun,
      updateRun,
      createAgentRun,
      updateAgentRun,
      getWithAgents,
      findByIdempotencyKey: vi.fn(async (_userId: string, key: string) =>
        run?.idempotencyKey === key ? run : null,
      ),
    },
    nutritionContext: {
      listFoodEntries: vi.fn(async () => entries),
      getActiveTarget: vi.fn(async () =>
        targetAvailable
          ? {
              id: '55555555-5555-4555-8555-555555555555',
              revision: 11n,
              effectiveFrom: new Date('2026-07-01T00:00:00.000Z'),
              effectiveTo: null,
              calories: 2_200,
              proteinGrams: 170,
              carbsGrams: 250,
              fatGrams: 70,
              fiberGrams: null,
              waterMl: null,
              ...targetOverrides,
            }
          : null,
      ),
      getLatestWeight: vi.fn(async () => ({
        value: 70,
        unit: 'kg',
        measuredAt: new Date('2026-07-21T08:00:00.000Z'),
      })),
      getFitnessProfile: vi.fn(async () =>
        fitnessProfileAvailable
          ? {
              id: '66666666-6666-4666-8666-666666666666',
              revision: 4n,
              dateOfBirth: new Date('2000-05-12T00:00:00.000Z'),
              calculationSex: 'male',
              heightCm: 175,
              goal: 'fat_loss',
              activityLevel: 'moderate',
              trainingExperience: 'intermediate',
              trainingDaysPerWeek: 4,
              targetWeightKg: 68,
              targetWeeklyWeightChangeKg: -0.4,
            }
          : null,
      ),
    },
  } as unknown as RepositoryLayer;

  return { repositories, createRun };
};

describe('nutrition coach orchestrator', () => {
  it('persists a deterministic review and reuses idempotency when profile input is missing', async () => {
    const harness = createHarness(3);
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => baseTime,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_review',
      lookbackDays: 3,
      idempotencyKey: 'nutrition-review-1',
    });

    expect(result.run.status).toBe('completed');
    expect(result.run.domain).toBe('nutrition');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'nutrition-math',
      'nutrition-agent-readiness',
    ]);
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-review',
        agentReadiness: expect.objectContaining({ status: 'needs_input' }),
        energyMetrics: null,
      }),
    );

    const duplicate = await orchestrator.startRun(userId, {
      requestType: 'nutrition_review',
      lookbackDays: 3,
      idempotencyKey: 'nutrition-review-1',
    });
    expect(duplicate.run.id).toBe(runId);
    expect(harness.createRun).toHaveBeenCalledTimes(1);
  });

  it('calculates deterministic energy metrics when the fitness profile is ready', async () => {
    const harness = createHarness(3, true, {}, true);
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => baseTime,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_review',
      lookbackDays: 3,
    });

    expect(result.run.status).toBe('completed');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'nutrition-math',
      'nutrition-agent-readiness',
      'nutrition-energy',
    ]);
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-review',
        agentReadiness: expect.objectContaining({
          status: 'ready',
          ageYears: 26,
          profileRevision: 4,
        }),
        energyMetrics: expect.objectContaining({
          formulaVersion: 'mifflin-st-jeor-v1',
          bmrCalories: 1669,
          tdeeCalories: 2587,
          goalAdjustedCalories: 2147,
          permissibleCalories: { min: 2047, max: 2247 },
        }),
      }),
    );
  });

  it('persists a guarded target proposal without applying it', async () => {
    const harness = createHarness(3);
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => baseTime,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_target_proposal',
      lookbackDays: 3,
    });

    expect(result.run.status).toBe('completed');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'nutrition-math',
      'nutrition-agent-readiness',
      'nutrition-target-proposal',
      'nutrition-target-guardrail',
    ]);
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-target-proposal',
        agentReadiness: expect.objectContaining({ status: 'needs_input' }),
        energyMetrics: null,
        targetRevision: 11,
        requiresConfirmation: true,
        applied: false,
        guardrail: expect.objectContaining({
          status: 'valid',
          approvedForAutomaticApply: false,
        }),
      }),
    );
  });

  it('rejects an unreconcilable target without executing the guardrail', async () => {
    const harness = createHarness(3, true, {
      calories: 100,
      proteinGrams: 50,
      carbsGrams: 50,
      fatGrams: 10,
    });
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => baseTime,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_target_proposal',
      lookbackDays: 3,
    });

    expect(result.run.status).toBe('rejected');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'nutrition-math',
      'nutrition-agent-readiness',
      'nutrition-target-proposal',
    ]);
    expect(result.agentRuns[2]).toMatchObject({
      status: 'rejected',
      error: { code: 'NUTRITION_TARGET_UNRECONCILABLE' },
    });
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-run-rejected',
        reason: 'nutrition_target_unreconcilable',
        code: 'NUTRITION_TARGET_UNRECONCILABLE',
      }),
    );
  });

  it('rejects a target proposal when no active target exists', async () => {
    const harness = createHarness(3, false);
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => baseTime,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_target_proposal',
      lookbackDays: 3,
    });

    expect(result.run.status).toBe('rejected');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'nutrition-math',
      'nutrition-agent-readiness',
    ]);
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-run-rejected',
        reason: 'nutrition_target_unavailable',
      }),
    );
  });

  it('rejects a run with insufficient logged days before readiness evaluation', async () => {
    const harness = createHarness(1);
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => baseTime,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_review',
      lookbackDays: 7,
    });

    expect(result.run.status).toBe('rejected');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'nutrition-math',
    ]);
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-run-rejected',
        reason: 'insufficient_logged_days',
      }),
    );
  });
});
