import { describe, expect, it, vi } from 'vitest';

import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';
import type {
  CoachAgentRunRow,
  CoachRunRow,
} from '../../schema/coach/index.js';
import {
  evaluateNutritionSourceTrust,
  evaluateStandaloneStrengthSourceTrust,
} from './coach-run-source-trust.js';

const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const runId = '33333333-3333-4333-8333-333333333333';
const targetId = '44444444-4444-4444-8444-444444444444';
const sessionId = '55555555-5555-4555-8555-555555555555';
const setId = '66666666-6666-4666-8666-666666666666';
const agentRunId = '77777777-7777-4777-8777-777777777777';
const timestamp = new Date('2026-07-25T12:00:00.000Z');

const makeRun = (input: {
  domain: CoachRunRow['domain'];
  requestType: CoachRunRow['requestType'];
  contextSnapshot?: Record<string, unknown>;
  result: Record<string, unknown>;
  agentRuns?: CoachAgentRunRow[];
}): CoachRunWithAgents => ({
  run: {
    id: runId,
    userId,
    domain: input.domain,
    requestType: input.requestType,
    status: 'completed',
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
  agentRuns: input.agentRuns ?? [],
});

const nutritionRun = (applied = false): CoachRunWithAgents =>
  makeRun({
    domain: 'nutrition',
    requestType: 'nutrition_target_proposal',
    result: {
      kind: 'nutrition-target-proposal',
      targetId,
      targetRevision: 4,
      proposal: {
        currentTargets: {
          calories: 2400,
          protein: 160,
          carbs: 280,
          fats: 70,
        },
      },
      applied,
    },
  });

const strengthContext = {
  schemaVersion: 1 as const,
  sourceSession: {
    id: sessionId,
    revision: 7,
    workoutTitle: 'Upper body',
    finishedAt: '2026-07-25T11:00:00.000Z',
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

const strengthRun = (applied = false): CoachRunWithAgents => {
  const agentRun: CoachAgentRunRow = {
    id: agentRunId,
    coachRunId: runId,
    userId,
    sequence: 3,
    agentName: 'strength-strategy-agent',
    status: 'completed',
    policyVersion: 'strength-strategy-v1',
    inputSnapshot: strengthContext,
    output: null,
    error: null,
    startedAt: timestamp,
    completedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  return makeRun({
    domain: 'strength',
    requestType: 'strength_strategy_proposal',
    result: {
      kind: 'strength-strategy-proposal',
      proposal: { sourceSessionId: sessionId },
      applied,
    },
    agentRuns: [agentRun],
  });
};

const nutritionRepositories = (
  input: {
    revision?: bigint;
    calories?: number;
    owner?: string;
    missing?: boolean;
  } = {},
) => {
  const getById = vi.fn(async () =>
    input.missing
      ? null
      : {
          id: targetId,
          userId: input.owner ?? userId,
          revision: input.revision ?? 4n,
          calories: input.calories ?? 2400,
          proteinGrams: 160,
          carbsGrams: 280,
          fatGrams: 70,
          deletedAt: null,
        },
  );
  return {
    repositories: {
      nutritionTargets: { getById },
    } as unknown as RepositoryLayer,
    getById,
  };
};

const strengthRepositories = (revision = 7n) => {
  const getCompletedSessionById = vi.fn(async () => ({
    id: sessionId,
    revision,
    startedAt: new Date('2026-07-25T10:00:00.000Z'),
    endedAt: new Date('2026-07-25T11:00:00.000Z'),
    durationMinutes: 60,
    notes: null,
    sessionData: { workoutTitle: 'Upper body' },
  }));
  return {
    repositories: {
      strengthContext: {
        getCompletedSessionById,
        listSetsForSessions: vi.fn(async () => []),
      },
    } as unknown as RepositoryLayer,
    getCompletedSessionById,
  };
};

describe('Coach run source trust', () => {
  it('marks an unchanged Nutrition target current', async () => {
    const harness = nutritionRepositories();
    await expect(
      evaluateNutritionSourceTrust({
        repositories: harness.repositories,
        userId,
        runWithAgents: nutritionRun(),
        key: 'proposal',
        applied: false,
      }),
    ).resolves.toEqual({
      key: 'proposal',
      state: 'current',
      sourceEntityType: 'nutrition_target',
      proposalRevision: 4,
      currentRevision: 4,
    });
  });

  it('marks revision or value changes stale', async () => {
    const revisionChanged = nutritionRepositories({ revision: 5n });
    await expect(
      evaluateNutritionSourceTrust({
        repositories: revisionChanged.repositories,
        userId,
        runWithAgents: nutritionRun(),
        key: 'proposal',
        applied: false,
      }),
    ).resolves.toMatchObject({ state: 'stale', currentRevision: 5 });

    const valueChanged = nutritionRepositories({ calories: 2450 });
    await expect(
      evaluateNutritionSourceTrust({
        repositories: valueChanged.repositories,
        userId,
        runWithAgents: nutritionRun(),
        key: 'proposal',
        applied: false,
      }),
    ).resolves.toMatchObject({ state: 'stale', currentRevision: 4 });
  });

  it('fails closed for unavailable or wrong-owner Nutrition sources', async () => {
    const wrongOwner = nutritionRepositories({ owner: otherUserId });
    await expect(
      evaluateNutritionSourceTrust({
        repositories: wrongOwner.repositories,
        userId,
        runWithAgents: nutritionRun(),
        key: 'proposal',
        applied: false,
      }),
    ).resolves.toMatchObject({ state: 'unavailable', currentRevision: null });
  });

  it('does not re-evaluate an already applied Nutrition mutation', async () => {
    const harness = nutritionRepositories({ revision: 99n });
    await expect(
      evaluateNutritionSourceTrust({
        repositories: harness.repositories,
        userId,
        runWithAgents: nutritionRun(true),
        key: 'proposal',
        applied: true,
      }),
    ).resolves.toMatchObject({ state: 'applied', proposalRevision: 4 });
    expect(harness.getById).not.toHaveBeenCalled();
  });

  it('maps standalone Strength revision checks to current and stale states', async () => {
    const current = strengthRepositories();
    await expect(
      evaluateStandaloneStrengthSourceTrust({
        repositories: current.repositories,
        userId,
        runWithAgents: strengthRun(),
        applied: false,
      }),
    ).resolves.toEqual({
      key: 'proposal',
      state: 'current',
      sourceEntityType: 'workout_session',
      proposalRevision: 7,
      currentRevision: 7,
    });

    const stale = strengthRepositories(8n);
    await expect(
      evaluateStandaloneStrengthSourceTrust({
        repositories: stale.repositories,
        userId,
        runWithAgents: strengthRun(),
        applied: false,
      }),
    ).resolves.toMatchObject({ state: 'stale', currentRevision: 8 });
  });

  it('does not re-evaluate an already applied Strength mutation', async () => {
    const harness = strengthRepositories(99n);
    await expect(
      evaluateStandaloneStrengthSourceTrust({
        repositories: harness.repositories,
        userId,
        runWithAgents: strengthRun(true),
        applied: true,
      }),
    ).resolves.toMatchObject({ state: 'applied', proposalRevision: 7 });
    expect(harness.getCompletedSessionById).not.toHaveBeenCalled();
  });
});
