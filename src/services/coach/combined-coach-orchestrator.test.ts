import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';
import type {
  CoachAgentRunRow,
  CoachRunRow,
} from '../../schema/coach/index.js';
import type { NutritionCoachOrchestrator } from './nutrition-coach-orchestrator.js';
import type { SafetyRecoveryOrchestrator } from './safety-recovery-orchestrator.js';
import type { StrengthCoachOrchestrator } from './strength-coach-orchestrator.js';
import { createCombinedCoachOrchestrator } from './combined-coach-orchestrator.js';

const userId = '11111111-1111-4111-8111-111111111111';
const parentRunId = '22222222-2222-4222-8222-222222222222';
const strengthRunId = '33333333-3333-4333-8333-333333333333';
const nutritionRunId = '44444444-4444-4444-8444-444444444444';
const safetyRunId = '55555555-5555-4555-8555-555555555555';
const primarySessionId = '66666666-6666-4666-8666-666666666666';
const timestamp = new Date('2026-07-23T12:00:00.000Z');

const makeChild = (input: {
  id: string;
  domain: 'strength' | 'nutrition' | 'safety_recovery';
  requestType: 'session_review' | 'nutrition_review' | 'safety_recovery_review';
  status?: 'completed' | 'rejected';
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
    contextSnapshot: {},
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

const strengthReady = makeChild({
  id: strengthRunId,
  domain: 'strength',
  requestType: 'session_review',
  result: {
    kind: 'strength-session-review',
    primarySessionId,
    metrics: {
      completedSets: 6,
      totalReps: 48,
      totalTonnage: 3_840,
      averageActualRpe: 8,
    },
  },
});

const nutritionReady = makeChild({
  id: nutritionRunId,
  domain: 'nutrition',
  requestType: 'nutrition_review',
  result: {
    kind: 'nutrition-review',
    metrics: {
      dataCompleteness: { trackedDays: 7, coveragePercent: 100 },
      averages: {
        perTrackedDay: { calories: 2_400, protein: 170, carbs: 270, fats: 70 },
      },
    },
    agentReadiness: { status: 'ready' },
    targetAvailable: true,
  },
});

const safetyReady = makeChild({
  id: safetyRunId,
  domain: 'safety_recovery',
  requestType: 'safety_recovery_review',
  result: {
    kind: 'safety-recovery-review',
    readiness: {
      status: 'ready',
      recommendedLoadMultiplier: 1,
      restrictions: [],
      issues: [],
    },
  },
});

const createHarness = (existingRun: CoachRunRow | null = null) => {
  let run: CoachRunRow = {
    id: parentRunId,
    userId,
    domain: 'combined',
    requestType: 'combined_review',
    status: 'queued',
    idempotencyKey: 'combined-1',
    requestData: {},
    contextSnapshot: null,
    result: null,
    error: null,
    policyVersions: { finalGuardrail: 'combined-coach-review-v1' },
    requestedAt: timestamp,
    startedAt: null,
    completedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const agentRuns: CoachAgentRunRow[] = [];
  const findByIdempotencyKey = vi.fn(async () => existingRun);
  const getWithAgents = vi.fn(async (id: string, requestedUserId: string) =>
    id === run.id && requestedUserId === userId ? { run, agentRuns } : null,
  );
  const createRun = vi.fn(async () => run);
  const updateRun = vi.fn(
    async (input: {
      status: CoachRunRow['status'];
      contextSnapshot?: Record<string, unknown> | null;
      result?: Record<string, unknown> | null;
      error?: CoachRunRow['error'];
      startedAt?: Date | null;
      completedAt?: Date | null;
      updatedAt?: Date;
    }) => {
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
        updatedAt: input.updatedAt ?? run.updatedAt,
      };
      return run;
    },
  );
  const createAgentRun = vi.fn(async () => {
    const agent: CoachAgentRunRow = {
      id: '77777777-7777-4777-8777-777777777777',
      coachRunId: parentRunId,
      userId,
      sequence: 1,
      agentName: 'combined-coach-final-guardrail',
      status: 'running',
      policyVersion: 'combined-coach-review-v1',
      inputSnapshot: {},
      output: null,
      error: null,
      startedAt: timestamp,
      completedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    agentRuns.push(agent);
    return agent;
  });
  const updateAgentRun = vi.fn(
    async (input: {
      status: CoachAgentRunRow['status'];
      output?: Record<string, unknown> | null;
      error?: CoachAgentRunRow['error'];
      completedAt?: Date | null;
      updatedAt?: Date;
    }) => {
      const current = agentRuns[0];
      if (!current) throw new Error('Missing agent fixture');
      const updated: CoachAgentRunRow = {
        ...current,
        status: input.status,
        ...(input.output === undefined ? {} : { output: input.output }),
        ...(input.error === undefined ? {} : { error: input.error }),
        ...(input.completedAt === undefined
          ? {}
          : { completedAt: input.completedAt }),
        updatedAt: input.updatedAt ?? current.updatedAt,
      };
      agentRuns[0] = updated;
      return updated;
    },
  );

  const repositories = {
    coachRuns: {
      findByIdempotencyKey,
      getWithAgents,
      createRun,
      updateRun,
      createAgentRun,
      updateAgentRun,
    },
  } as unknown as RepositoryLayer;

  return {
    repositories,
    get run() {
      return run;
    },
    agentRuns,
    mocks: {
      findByIdempotencyKey,
      createRun,
      updateRun,
      createAgentRun,
      updateAgentRun,
    },
  };
};

const childOrchestrators = (
  input: {
    strength?: CoachRunWithAgents;
    nutrition?: CoachRunWithAgents;
    safety?: CoachRunWithAgents;
  } = {},
) => {
  const strengthStart = vi.fn(async () => input.strength ?? strengthReady);
  const nutritionStart = vi.fn(async () => input.nutrition ?? nutritionReady);
  const safetyStart = vi.fn(async () => input.safety ?? safetyReady);
  return {
    strengthStart,
    nutritionStart,
    safetyStart,
    strength: {
      startRun: strengthStart,
      getRun: vi.fn(),
    } as unknown as StrengthCoachOrchestrator,
    nutrition: {
      startRun: nutritionStart,
      getRun: vi.fn(),
    } as unknown as NutritionCoachOrchestrator,
    safety: {
      startRun: safetyStart,
      getRun: vi.fn(),
    } as unknown as SafetyRecoveryOrchestrator,
  };
};

describe('Combined Coach orchestrator', () => {
  it('runs three deterministic child reviews and persists the final guardrail', async () => {
    const harness = createHarness();
    const children = childOrchestrators();
    const orchestrator = createCombinedCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      strengthOrchestrator: children.strength,
      nutritionOrchestrator: children.nutrition,
      safetyOrchestrator: children.safety,
      now: () => timestamp,
    });

    const result = await orchestrator.startRun(userId, {
      requestedSessionId: primarySessionId,
      strengthHistoryLimit: 8,
      nutritionLookbackDays: 7,
      safetyLookbackDays: 14,
      idempotencyKey: 'combined-1',
    });

    expect(children.strengthStart).toHaveBeenCalledWith(userId, {
      requestType: 'session_review',
      requestedSessionId: primarySessionId,
      historyLimit: 8,
      idempotencyKey: `combined:${parentRunId}:strength`,
    });
    expect(children.nutritionStart).toHaveBeenCalledWith(userId, {
      requestType: 'nutrition_review',
      lookbackDays: 7,
      idempotencyKey: `combined:${parentRunId}:nutrition`,
    });
    expect(children.safetyStart).toHaveBeenCalledWith(userId, {
      lookbackDays: 14,
      idempotencyKey: `combined:${parentRunId}:safety`,
    });
    expect(result.run.status).toBe('completed');
    expect(result.run.result).toMatchObject({
      kind: 'combined-coach-review',
      review: { status: 'ready', automaticApplication: false },
      childRunIds: {
        strength: strengthRunId,
        nutrition: nutritionRunId,
        safety: safetyRunId,
      },
    });
    expect(result.agentRuns).toHaveLength(1);
    expect(result.agentRuns[0]).toMatchObject({
      agentName: 'combined-coach-final-guardrail',
      status: 'completed',
      policyVersion: 'combined-coach-review-v1',
      output: { status: 'ready', automaticApplication: false },
    });
  });

  it('rejects the parent when Safety explicitly blocks training', async () => {
    const blockedSafety = makeChild({
      id: safetyRunId,
      domain: 'safety_recovery',
      requestType: 'safety_recovery_review',
      status: 'rejected',
      result: {
        kind: 'safety-recovery-run-rejected',
        readiness: {
          status: 'blocked',
          recommendedLoadMultiplier: 0,
          restrictions: [{}],
          issues: [{}],
        },
      },
    });
    const harness = createHarness();
    const children = childOrchestrators({ safety: blockedSafety });
    const orchestrator = createCombinedCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      strengthOrchestrator: children.strength,
      nutritionOrchestrator: children.nutrition,
      safetyOrchestrator: children.safety,
      now: () => timestamp,
    });

    const result = await orchestrator.startRun(userId, {
      idempotencyKey: 'combined-1',
    });

    expect(result.run.status).toBe('rejected');
    expect(result.run.result).toMatchObject({
      kind: 'combined-coach-run-rejected',
      reason: 'combined_coach_hard_block',
      review: { status: 'blocked', automaticApplication: false },
    });
  });

  it('returns an existing parent run without creating child runs again', async () => {
    const existing: CoachRunRow = {
      ...createHarness().run,
      status: 'completed',
      result: { kind: 'combined-coach-review' },
    };
    const harness = createHarness(existing);
    const children = childOrchestrators();
    const orchestrator = createCombinedCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      strengthOrchestrator: children.strength,
      nutritionOrchestrator: children.nutrition,
      safetyOrchestrator: children.safety,
      now: () => timestamp,
    });

    const result = await orchestrator.startRun(userId, {
      idempotencyKey: 'combined-1',
    });

    expect(result.run.id).toBe(parentRunId);
    expect(harness.mocks.createRun).not.toHaveBeenCalled();
    expect(children.strengthStart).not.toHaveBeenCalled();
    expect(children.nutritionStart).not.toHaveBeenCalled();
    expect(children.safetyStart).not.toHaveBeenCalled();
  });

  it('marks both final agent and parent failed when a child result is malformed', async () => {
    const malformedStrength = makeChild({
      id: strengthRunId,
      domain: 'strength',
      requestType: 'session_review',
      result: {
        kind: 'strength-session-review',
        primarySessionId,
        metrics: { completedSets: 'six' },
      },
    });
    const harness = createHarness();
    const children = childOrchestrators({ strength: malformedStrength });
    const orchestrator = createCombinedCoachOrchestrator({} as Database, {
      repositories: harness.repositories,
      strengthOrchestrator: children.strength,
      nutritionOrchestrator: children.nutrition,
      safetyOrchestrator: children.safety,
      now: () => timestamp,
    });

    await expect(
      orchestrator.startRun(userId, { idempotencyKey: 'combined-1' }),
    ).rejects.toThrow('Invalid combined review field: strength.completedSets');
    expect(harness.run.status).toBe('failed');
    expect(harness.run.error).toMatchObject({
      code: 'COMBINED_COACH_RUN_FAILED',
    });
    expect(harness.agentRuns[0]).toMatchObject({
      status: 'failed',
      error: { code: 'COMBINED_COACH_RUN_FAILED' },
    });
  });
});
