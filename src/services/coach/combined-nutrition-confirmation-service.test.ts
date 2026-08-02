import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import type {
  CoachRunWithAgents,
  RepositoryLayer,
} from '../../repositories/index.js';
import type { CoachRunRow } from '../../schema/coach/index.js';
import type { NutritionTargetConfirmationService } from './nutrition-target-confirmation-service.js';
import { createCombinedNutritionConfirmationService } from './combined-nutrition-confirmation-service.js';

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

type ParentPolicy = 'combined-coach-proposal-v2' | 'combined-coach-proposal-v3';

const makeRun = (input: {
  id: string;
  domain: CoachRunRow['domain'];
  requestType: CoachRunRow['requestType'];
  result: Record<string, unknown>;
}): CoachRunWithAgents => ({
  run: {
    id: input.id,
    userId,
    domain: input.domain,
    requestType: input.requestType,
    status: 'completed',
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

const strengthChild = () =>
  makeRun({
    id: strengthRunId,
    domain: 'strength',
    requestType: 'next_workout_proposal',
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

const nutritionResult = (
  applied = false,
  proposedCalories = 2_400,
): Record<string, unknown> => ({
  kind: 'nutrition-target-proposal',
  proposal: {
    currentTargets: { calories: 2_400, protein: 160, carbs: 280, fats: 70 },
    proposedTargets: {
      calories: proposedCalories,
      protein: 165,
      carbs: 273,
      fats: 72,
    },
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
  applied,
  ...(applied
    ? {
        appliedAt: timestamp.toISOString(),
        appliedRevision: 12,
        confirmationIdempotencyKey: `coach-confirm:${nutritionRunId}:existing`,
      }
    : {}),
});

const nutritionChild = (applied = false, proposedCalories = 2_400) =>
  makeRun({
    id: nutritionRunId,
    domain: 'nutrition',
    requestType: 'nutrition_target_proposal',
    result: nutritionResult(applied, proposedCalories),
  });

const safetyChild = (blocked = false) =>
  makeRun({
    id: safetyRunId,
    domain: 'safety_recovery',
    requestType: 'safety_recovery_review',
    result: {
      kind: 'safety-recovery-review',
      readiness: {
        status: 'modify',
        recommendedLoadMultiplier: blocked ? 1 : 0.8,
        restrictions: [
          {
            limitationId,
            bodyRegion: 'shoulder',
            side: 'left',
            severity: 'moderate',
            action: blocked ? 'avoid_movement' : 'reduce_load',
            movementPatterns: blocked ? ['horizontal_push'] : [],
            maximumLoadMultiplier: blocked ? 0 : 0.8,
          },
        ],
        issues: [{}],
        approvedForAutomaticApply: false,
      },
    },
  });

const parentRun = (
  policyVersion: ParentPolicy = 'combined-coach-proposal-v3',
): CoachRunWithAgents =>
  makeRun({
    id: parentRunId,
    domain: 'combined',
    requestType: 'combined_proposal_review',
    result: {
      kind: 'combined-coach-proposal-review',
      review: {
        policyVersion,
        automaticApplication: false,
      },
      childRunIds: {
        strength: strengthRunId,
        nutrition: nutritionRunId,
        safety: safetyRunId,
      },
      applications: {
        effectiveStrength: {
          applied: true,
          templateId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        },
      },
    },
  });

const createHarness = (
  input: {
    parentPolicy?: ParentPolicy;
    nutritionApplied?: boolean;
    proposedCalories?: number;
    safetyBlocked?: boolean;
  } = {},
) => {
  let parent = parentRun(input.parentPolicy);
  const nutrition = nutritionChild(
    input.nutritionApplied,
    input.proposedCalories,
  );
  const runs = new Map<string, CoachRunWithAgents>([
    [parentRunId, parent],
    [strengthRunId, strengthChild()],
    [nutritionRunId, nutrition],
    [safetyRunId, safetyChild(input.safetyBlocked)],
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
  return {
    nutrition,
    repositories: {
      coachRuns: { getWithAgents, updateRun },
    } as unknown as RepositoryLayer,
  };
};

const appliedNutrition = (child: CoachRunWithAgents): CoachRunWithAgents => ({
  ...child,
  run: {
    ...child.run,
    result: nutritionResult(true),
    updatedAt: timestamp,
  },
});

const createService = (
  harness: ReturnType<typeof createHarness>,
  confirm = vi.fn(async () => appliedNutrition(harness.nutrition)),
) => ({
  confirm,
  service: createCombinedNutritionConfirmationService({} as Database, {
    repositories: harness.repositories,
    nutritionConfirmationService: {
      confirm,
    } as NutritionTargetConfirmationService,
    now: () => timestamp,
  }),
});

describe('Combined Nutrition confirmation service', () => {
  it('delegates an energy-neutral v3 proposal and records parent metadata', async () => {
    const harness = createHarness();
    const { confirm, service } = createService(harness);

    const result = await service.confirm({
      runId: parentRunId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-nutrition-1',
    });

    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: nutritionRunId,
        userId,
        deviceId,
        idempotencyKey: expect.stringMatching(
          /^combined-nutrition-[a-f0-9]{32}$/,
        ),
      }),
    );
    expect(result.run.result).toEqual(
      expect.objectContaining({
        applications: {
          effectiveStrength: expect.any(Object),
          nutrition: expect.objectContaining({
            applied: true,
            childRunId: nutritionRunId,
            targetId,
            appliedRevision: 12,
            requestType: 'nutrition_target_proposal',
          }),
        },
      }),
    );
  });

  it('retains persisted v2 parent compatibility after v3 rollout', async () => {
    const harness = createHarness({
      parentPolicy: 'combined-coach-proposal-v2',
    });
    const { confirm, service } = createService(harness);

    await expect(
      service.confirm({
        runId: parentRunId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-nutrition-v2',
      }),
    ).resolves.toMatchObject({ run: { id: parentRunId } });
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('holds a non-zero calorie delta instead of starting a mutation', async () => {
    const harness = createHarness({ proposedCalories: 2_500 });
    const confirm = vi.fn();
    const { service } = createService(harness, confirm);

    await expect(
      service.confirm({
        runId: parentRunId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-nutrition-delta',
      }),
    ).rejects.toMatchObject({ code: 'COACH_COMBINED_NUTRITION_UNAVAILABLE' });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('rejects a new Nutrition mutation when the latest Combined review is blocked', async () => {
    const harness = createHarness({ safetyBlocked: true });
    const confirm = vi.fn();
    const { service } = createService(harness, confirm);

    await expect(
      service.confirm({
        runId: parentRunId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-nutrition-2',
      }),
    ).rejects.toMatchObject({ code: 'COACH_COMBINED_NUTRITION_UNAVAILABLE' });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('repairs parent audit metadata before revalidation when the child was already applied', async () => {
    const harness = createHarness({
      parentPolicy: 'combined-coach-proposal-v2',
      nutritionApplied: true,
      safetyBlocked: true,
    });
    const confirm = vi.fn();
    const { service } = createService(harness, confirm);

    const result = await service.confirm({
      runId: parentRunId,
      userId,
      deviceId,
      idempotencyKey: 'confirm-nutrition-3',
    });

    expect(confirm).not.toHaveBeenCalled();
    expect(result.run.result).toEqual(
      expect.objectContaining({
        applications: {
          effectiveStrength: expect.any(Object),
          nutrition: expect.objectContaining({
            applied: true,
            childRunId: nutritionRunId,
            targetId,
            appliedRevision: 12,
          }),
        },
      }),
    );
  });

  it('fails closed when an applied child is missing revision metadata', async () => {
    const harness = createHarness({ nutritionApplied: true });
    const child = harness.nutrition.run.result as Record<string, unknown>;
    delete child.appliedRevision;
    const confirm = vi.fn();
    const { service } = createService(harness, confirm);

    await expect(
      service.confirm({
        runId: parentRunId,
        userId,
        deviceId,
        idempotencyKey: 'confirm-nutrition-4',
      }),
    ).rejects.toMatchObject({ code: 'COACH_COMBINED_NUTRITION_INVALID' });
    expect(confirm).not.toHaveBeenCalled();
  });
});
