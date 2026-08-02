import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type { StructuredModelClient } from '../../modules/coach/agents/index.js';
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
const now = new Date('2026-07-23T12:00:00.000Z');

const validProposal = {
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

const invalidProposal = {
  ...validProposal,
  calorieTarget: 2_500,
  macros: { protein: 100, carbs: 320, fats: 35 },
  adjustmentCadenceDays: 30,
};

const createHarness = () => {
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
        requestedAt: input.requestedAt ?? now,
        startedAt: null,
        completedAt: null,
        createdAt: input.requestedAt ?? now,
        updatedAt: input.requestedAt ?? now,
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
        updatedAt: input.updatedAt ?? now,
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
        createdAt: input.startedAt ?? now,
        updatedAt: input.startedAt ?? now,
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
        updatedAt: input.updatedAt ?? now,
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
          agentRuns: [...agentRuns].sort((a, b) => a.sequence - b.sequence),
        }
      : null,
  );

  const entries = Array.from({ length: 3 }, (_, index) => ({
    id: `44444444-4444-4444-8444-${String(index + 1).padStart(12, '0')}`,
    name: `Day ${index + 1}`,
    brandName: null,
    source: 'manual',
    consumedAt: new Date(Date.UTC(2026, 6, 21 + index, 12)),
    mealType: 'lunch',
    quantity: 1,
    unit: 'serving',
    calories: 2_200,
    proteinGrams: 160,
    carbsGrams: 250,
    fatGrams: 62,
  }));

  const repositories = {
    coachRuns: {
      createRun,
      updateRun,
      createAgentRun,
      updateAgentRun,
      getWithAgents,
      findByIdempotencyKey: vi.fn(async () => null),
    },
    nutritionContext: {
      listFoodEntries: vi.fn(async () => entries),
      getActiveTarget: vi.fn(async () => ({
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
      })),
      getLatestWeight: vi.fn(async () => ({
        value: 70,
        unit: 'kg',
        measuredAt: new Date('2026-07-22T08:00:00.000Z'),
      })),
      getFitnessProfile: vi.fn(async () => ({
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
      })),
    },
  } as unknown as RepositoryLayer;

  return { repositories };
};

const createClient = (outputs: unknown[]): StructuredModelClient => {
  const generateStructured = vi.fn(async (request) => {
    const output = outputs[Math.min(request.attempt - 1, outputs.length - 1)];
    return {
      provider: 'fixture',
      model: 'fixture-nutrition-model',
      output,
      latencyMs: 10,
      usage: { inputTokens: 100, outputTokens: 50 },
    };
  });
  return { generateStructured };
};

describe('nutrition strategy orchestrator', () => {
  it('rejects with a typed result when production has no model provider', async () => {
    const harness = createHarness();
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_strategy_proposal',
      lookbackDays: 3,
    });

    expect(result.run.status).toBe('rejected');
    expect(result.agentRuns.map((item) => item.agentName)).toEqual([
      'nutrition-math',
      'nutrition-agent-readiness',
      'nutrition-energy',
    ]);
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-run-rejected',
        reason: 'nutrition_model_provider_unavailable',
      }),
    );
  });

  it('persists a validated structured strategy proposal without applying it', async () => {
    const harness = createHarness();
    const client = createClient([validProposal]);
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      modelClient: client,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_strategy_proposal',
      lookbackDays: 3,
    });

    expect(result.run.status).toBe('completed');
    expect(result.agentRuns.map((item) => item.agentName)).toEqual([
      'nutrition-math',
      'nutrition-agent-readiness',
      'nutrition-energy',
      'nutrition-strategy-agent',
      'nutrition-strategy-guardrail',
    ]);
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-strategy-proposal',
        proposal: validProposal,
        guardrail: expect.objectContaining({ status: 'valid' }),
        model: expect.objectContaining({
          provider: 'fixture',
          model: 'fixture-nutrition-model',
          attempts: 1,
        }),
        requiresConfirmation: true,
        applied: false,
      }),
    );
  });

  it('retries deterministic guardrail issues and persists the repaired proposal', async () => {
    const harness = createHarness();
    const client = createClient([invalidProposal, validProposal]);
    const generateStructured = vi.mocked(client.generateStructured);
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      modelClient: client,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_strategy_proposal',
      lookbackDays: 3,
    });

    expect(result.run.status).toBe('completed');
    expect(generateStructured).toHaveBeenCalledTimes(2);
    expect(generateStructured.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        attempt: 2,
        validationIssues: expect.arrayContaining([
          expect.objectContaining({
            code: 'NUTRITION_STRATEGY_CALORIES_OUTSIDE_RANGE',
            path: 'calorieTarget',
          }),
          expect.objectContaining({
            code: 'NUTRITION_STRATEGY_MACRO_CALORIES_BLOCKED',
            path: 'macros',
          }),
        ]),
      }),
    );
    expect(result.run.result).toEqual(
      expect.objectContaining({
        proposal: validProposal,
        model: expect.objectContaining({ attempts: 2, latencyMs: 20 }),
      }),
    );
  });

  it('rejects after three deterministically invalid strategy attempts', async () => {
    const harness = createHarness();
    const client = createClient([invalidProposal]);
    const orchestrator = createNutritionCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      modelClient: client,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'nutrition_strategy_proposal',
      lookbackDays: 3,
    });

    expect(result.run.status).toBe('rejected');
    expect(result.agentRuns.map((item) => item.agentName)).toEqual([
      'nutrition-math',
      'nutrition-agent-readiness',
      'nutrition-energy',
      'nutrition-strategy-agent',
    ]);
    expect(result.agentRuns[3]).toMatchObject({
      status: 'rejected',
      error: {
        code: 'COACH_STRUCTURED_OUTPUT_INVALID',
        details: expect.objectContaining({ attempts: 3 }),
      },
    });
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'nutrition-run-rejected',
        reason: 'nutrition_strategy_invalid_after_retries',
        attempts: 3,
      }),
    );
  });
});
