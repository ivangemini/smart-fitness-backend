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
import { createCombinedCoachProposalOrchestrator } from './combined-coach-proposal-orchestrator.js';

const userId = '11111111-1111-4111-8111-111111111111';
const parentRunId = '22222222-2222-4222-8222-222222222222';
const strengthRunId = '33333333-3333-4333-8333-333333333333';
const nutritionRunId = '44444444-4444-4444-8444-444444444444';
const safetyRunId = '55555555-5555-4555-8555-555555555555';
const sessionId = '66666666-6666-4666-8666-666666666666';
const timestamp = new Date('2026-07-23T12:00:00.000Z');

const makeChild = (input: {
  id: string;
  domain: 'strength' | 'nutrition' | 'safety_recovery';
  requestType:
    | 'next_workout_proposal'
    | 'nutrition_target_proposal'
    | 'safety_recovery_review';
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
  requestType: 'next_workout_proposal',
  result: {
    kind: 'strength-next-workout-proposal',
    proposal: {
      sourceSessionId: sessionId,
      sets: [
        {
          sourceSetId: '77777777-7777-4777-8777-777777777777',
          exerciseId: 'bench-press',
          exerciseName: 'Bench Press',
          weight: 82.5,
          reps: 8,
          targetRpe: 8,
          adjustment: 'increase',
        },
      ],
    },
    guardrail: { status: 'valid', proposedTonnage: 660, issues: [] },
  },
});

const nutritionReady = makeChild({
  id: nutritionRunId,
  domain: 'nutrition',
  requestType: 'nutrition_target_proposal',
  result: {
    kind: 'nutrition-target-proposal',
    proposal: {
      currentTargets: { calories: 2_400, protein: 170, carbs: 280, fats: 70 },
      proposedTargets: { calories: 2_400, protein: 170, carbs: 273, fats: 70 },
      changed: true,
      requiresConfirmation: true,
    },
    guardrail: {
      status: 'valid',
      issues: [],
      requiresConfirmation: true,
      approvedForAutomaticApply: false,
    },
    targetId: '88888888-8888-4888-8888-888888888888',
    targetRevision: 12,
    requiresConfirmation: true,
    applied: false,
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
      approvedForAutomaticApply: false,
    },
  },
});

const createHarness = (existingRun: CoachRunRow | null = null) => {
  let run: CoachRunRow = {
    id: parentRunId,
    userId,
    domain: 'combined',
    requestType: 'combined_proposal_review',
    status: 'queued',
    idempotencyKey: 'combined-proposal-1',
    requestData: {},
    contextSnapshot: null,
    result: null,
    error: null,
    policyVersions: { finalGuardrail: 'combined-coach-proposal-v1' },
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
      id: '99999999-9999-4999-8999-999999999999',
      coachRunId: parentRunId,
      userId,
      sequence: 1,
      agentName: 'combined-coach-proposal-guardrail',
      status: 'running',
      policyVersion: 'combined-coach-proposal-v1',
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
    mocks: { createRun },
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

describe('Combined Coach proposal orchestrator', () => {
  it('runs deterministic child proposals and persists a read-only final guardrail', async () => {
    const harness = createHarness();
    const children = childOrchestrators();
    const orchestrator = createCombinedCoachProposalOrchestrator(
      {} as Database,
      {
        repositories: harness.repositories,
        strengthOrchestrator: children.strength,
        nutritionOrchestrator: children.nutrition,
        safetyOrchestrator: children.safety,
        now: () => timestamp,
      },
    );

    const result = await orchestrator.startRun(userId, {
      requestedSessionId: sessionId,
      strengthHistoryLimit: 8,
      nutritionLookbackDays: 7,
      safetyLookbackDays: 14,
      idempotencyKey: 'combined-proposal-1',
    });

    expect(children.strengthStart).toHaveBeenCalledWith(userId, {
      requestType: 'next_workout_proposal',
      requestedSessionId: sessionId,
      historyLimit: 8,
      idempotencyKey: `combined-proposal:${parentRunId}:strength`,
    });
    expect(children.nutritionStart).toHaveBeenCalledWith(userId, {
      requestType: 'nutrition_target_proposal',
      lookbackDays: 7,
      idempotencyKey: `combined-proposal:${parentRunId}:nutrition`,
    });
    expect(children.safetyStart).toHaveBeenCalledWith(userId, {
      lookbackDays: 14,
      idempotencyKey: `combined-proposal:${parentRunId}:safety`,
    });
    expect(result.run.status).toBe('completed');
    expect(result.run.result).toMatchObject({
      kind: 'combined-coach-proposal-review',
      review: {
        status: 'ready',
        pendingActions: [
          'review_strength_proposal',
          'confirm_nutrition_target',
        ],
        requiresExplicitConfirmation: true,
        automaticApplication: false,
      },
      childRunIds: {
        strength: strengthRunId,
        nutrition: nutritionRunId,
        safety: safetyRunId,
      },
    });
    expect(result.agentRuns).toHaveLength(1);
    expect(result.agentRuns[0]).toMatchObject({
      agentName: 'combined-coach-proposal-guardrail',
      status: 'completed',
      policyVersion: 'combined-coach-proposal-v1',
      output: { status: 'ready', automaticApplication: false },
    });
  });

  it('rejects the parent when Safety explicitly pauses training', async () => {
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
          approvedForAutomaticApply: false,
        },
      },
    });
    const harness = createHarness();
    const children = childOrchestrators({ safety: blockedSafety });
    const orchestrator = createCombinedCoachProposalOrchestrator(
      {} as Database,
      {
        repositories: harness.repositories,
        strengthOrchestrator: children.strength,
        nutritionOrchestrator: children.nutrition,
        safetyOrchestrator: children.safety,
        now: () => timestamp,
      },
    );

    const result = await orchestrator.startRun(userId, {
      idempotencyKey: 'combined-proposal-1',
    });

    expect(result.run.status).toBe('rejected');
    expect(result.run.result).toMatchObject({
      kind: 'combined-coach-proposal-run-rejected',
      reason: 'combined_coach_proposal_blocked',
      review: {
        status: 'blocked',
        maximumStrengthLoadMultiplier: 0,
        automaticApplication: false,
      },
    });
  });

  it('returns an existing parent without starting duplicate children', async () => {
    const existing: CoachRunRow = {
      ...createHarness().run,
      status: 'completed',
      result: { kind: 'combined-coach-proposal-review' },
    };
    const harness = createHarness(existing);
    const children = childOrchestrators();
    const orchestrator = createCombinedCoachProposalOrchestrator(
      {} as Database,
      {
        repositories: harness.repositories,
        strengthOrchestrator: children.strength,
        nutritionOrchestrator: children.nutrition,
        safetyOrchestrator: children.safety,
        now: () => timestamp,
      },
    );

    const result = await orchestrator.startRun(userId, {
      idempotencyKey: 'combined-proposal-1',
    });

    expect(result.run.id).toBe(parentRunId);
    expect(harness.mocks.createRun).not.toHaveBeenCalled();
    expect(children.strengthStart).not.toHaveBeenCalled();
    expect(children.nutritionStart).not.toHaveBeenCalled();
    expect(children.safetyStart).not.toHaveBeenCalled();
  });
});
