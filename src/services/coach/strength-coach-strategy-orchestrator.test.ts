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
import { createStrengthCoachOrchestrator } from './strength-coach-orchestrator.js';

const userId = '11111111-1111-4111-8111-111111111111';
const runId = '22222222-2222-4222-8222-222222222222';
const sessionId = '33333333-3333-4333-8333-333333333333';
const now = new Date('2026-07-23T12:00:00.000Z');
const sourceSetIds = [
  '44444444-4444-4444-8444-444444444441',
  '44444444-4444-4444-8444-444444444442',
  '44444444-4444-4444-8444-444444444443',
] as const;

const makeSet = (
  sourceSetId: string,
  weight: number,
  reps: number,
  adjustment: 'decrease' | 'maintain' | 'increase',
) => ({
  sourceSetId,
  exerciseId: 'bench-press',
  exerciseName: 'Bench Press',
  weight,
  reps,
  targetRpe: 8 as const,
  adjustment,
  rationaleCode:
    adjustment === 'increase'
      ? ('low_recorded_rpe' as const)
      : ('stable_performance' as const),
});

const validProposal = {
  schemaVersion: 'strength-strategy-v1',
  sourceSessionId: sessionId,
  strategy: 'progress',
  sets: [
    makeSet(sourceSetIds[0], 82.5, 8, 'increase'),
    makeSet(sourceSetIds[1], 80, 8, 'maintain'),
    makeSet(sourceSetIds[2], 80, 8, 'maintain'),
  ],
  rationaleCodes: ['primary_session_continuity', 'rpe_guided_progression'],
  caveatCodes: ['requires_confirmation', 'limitations_not_available'],
  dataQuality: 'sufficient',
  confidence: 0.84,
  userSummary:
    'Progress one set and maintain the remaining work within policy.',
} as const;

const invalidProposal = {
  ...validProposal,
  sets: validProposal.sets.map((set) => ({
    ...set,
    weight: 100,
    reps: 12,
    adjustment: 'increase' as const,
  })),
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
        id: `55555555-5555-4555-8555-${String(input.sequence).padStart(12, '0')}`,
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
          agentRuns: [...agentRuns].sort(
            (left, right) => left.sequence - right.sequence,
          ),
        }
      : null,
  );

  const repositories = {
    coachRuns: {
      createRun,
      updateRun,
      createAgentRun,
      updateAgentRun,
      getWithAgents,
      findByIdempotencyKey: vi.fn(async () => null),
    },
    strengthContext: {
      listRecentCompletedSessions: vi.fn(async () => [
        {
          id: sessionId,
          startedAt: new Date('2026-07-23T10:00:00.000Z'),
          endedAt: new Date('2026-07-23T11:00:00.000Z'),
          durationMinutes: 60,
          notes: null,
          sessionData: { workoutId: 'push-a', workoutTitle: 'Push A' },
        },
      ]),
      getCompletedSessionById: vi.fn(async () => null),
      listSetsForSessions: vi.fn(async () =>
        sourceSetIds.map((id, index) => ({
          id,
          workoutSessionId: sessionId,
          exerciseId: 'bench-press',
          exerciseName: 'Bench Press',
          exerciseOrder: 0,
          setOrder: index,
          weight: 80,
          reps: 8,
          completed: true,
          targetRpe: 8,
          actualRpe: index === 0 ? 7.5 : 8,
        })),
      ),
      getLatestWeight: vi.fn(async () => ({
        value: 70,
        unit: 'kg',
        measuredAt: new Date('2026-07-22T08:00:00.000Z'),
      })),
    },
  } as unknown as RepositoryLayer;

  return { repositories };
};

const createClient = (outputs: unknown[]): StructuredModelClient => ({
  generateStructured: vi.fn(async (request) => ({
    provider: 'fixture',
    model: 'fixture-strength-model',
    output: outputs[Math.min(request.attempt - 1, outputs.length - 1)],
    latencyMs: 12,
    usage: { inputTokens: 120, outputTokens: 60 },
  })),
});

describe('strength strategy orchestrator', () => {
  it('returns a typed rejection when no provider is configured', async () => {
    const harness = createHarness();
    const orchestrator = createStrengthCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'strength_strategy_proposal',
      historyLimit: 3,
    });

    expect(result.run.status).toBe('rejected');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'strength-data-completeness',
      'strength-metrics',
    ]);
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'strength-run-rejected',
        reason: 'strength_model_provider_unavailable',
      }),
    );
  });

  it('persists a validated structured strength preview without applying it', async () => {
    const harness = createHarness();
    const orchestrator = createStrengthCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      modelClient: createClient([validProposal]),
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'strength_strategy_proposal',
      historyLimit: 3,
    });

    expect(result.run.status).toBe('completed');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'strength-data-completeness',
      'strength-metrics',
      'strength-strategy-agent',
      'strength-strategy-guardrail',
    ]);
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'strength-strategy-proposal',
        proposal: validProposal,
        guardrail: expect.objectContaining({ status: 'valid' }),
        model: expect.objectContaining({
          provider: 'fixture',
          model: 'fixture-strength-model',
          attempts: 1,
        }),
        requiresConfirmation: true,
        applied: false,
      }),
    );
  });

  it('repairs deterministic validation failures on the second attempt', async () => {
    const harness = createHarness();
    const client = createClient([invalidProposal, validProposal]);
    const generateStructured = vi.mocked(client.generateStructured);
    const orchestrator = createStrengthCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      modelClient: client,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'strength_strategy_proposal',
      historyLimit: 3,
    });

    expect(result.run.status).toBe('completed');
    expect(generateStructured).toHaveBeenCalledTimes(2);
    expect(generateStructured.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        attempt: 2,
        validationIssues: expect.arrayContaining([
          expect.objectContaining({
            code: 'SET_WEIGHT_INCREASE_LIMIT_EXCEEDED',
            path: 'sets.0.weight',
          }),
          expect.objectContaining({
            code: 'VOLUME_INCREASE_LIMIT_EXCEEDED',
            path: 'totalTonnage',
          }),
        ]),
      }),
    );
    expect(result.run.result).toEqual(
      expect.objectContaining({
        proposal: validProposal,
        model: expect.objectContaining({ attempts: 2, latencyMs: 24 }),
      }),
    );
  });

  it('rejects after three deterministically invalid attempts', async () => {
    const harness = createHarness();
    const client = createClient([invalidProposal]);
    const orchestrator = createStrengthCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      modelClient: client,
      now: () => now,
    });

    const result = await orchestrator.startRun(userId, {
      requestType: 'strength_strategy_proposal',
      historyLimit: 3,
    });

    expect(result.run.status).toBe('rejected');
    expect(result.agentRuns.map((agentRun) => agentRun.agentName)).toEqual([
      'strength-data-completeness',
      'strength-metrics',
      'strength-strategy-agent',
    ]);
    expect(result.agentRuns[2]).toMatchObject({
      status: 'rejected',
      error: {
        code: 'COACH_STRUCTURED_OUTPUT_INVALID',
        details: expect.objectContaining({ attempts: 3 }),
      },
    });
    expect(result.run.result).toEqual(
      expect.objectContaining({
        kind: 'strength-run-rejected',
        reason: 'strength_strategy_invalid_after_retries',
        attempts: 3,
      }),
    );
  });
});
