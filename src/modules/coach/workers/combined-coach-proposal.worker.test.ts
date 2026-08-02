import { describe, expect, it } from 'vitest';

import type { CoachRunWithAgents } from '../../../repositories/index.js';
import {
  evaluateCombinedCoachProposal,
  type CombinedCoachProposalReview,
} from './combined-coach-proposal.worker.js';

const userId = '11111111-1111-4111-8111-111111111111';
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

const strengthProposal = (
  guardrailStatus: 'valid' | 'modify' | 'blocked' = 'valid',
): CoachRunWithAgents =>
  makeChild({
    id: '22222222-2222-4222-8222-222222222222',
    domain: 'strength',
    requestType: 'next_workout_proposal',
    status: guardrailStatus === 'blocked' ? 'rejected' : 'completed',
    result: {
      kind: 'strength-next-workout-proposal',
      proposal: {
        sourceSessionId: '33333333-3333-4333-8333-333333333333',
        sets: [
          {
            sourceSetId: '44444444-4444-4444-8444-444444444444',
            exerciseId: 'bench-press',
            exerciseName: 'Bench Press',
            weight: 82.5,
            reps: 8,
            targetRpe: 8,
            adjustment: 'increase',
          },
        ],
      },
      guardrail: {
        status: guardrailStatus,
        proposedTonnage: 660,
        issues: guardrailStatus === 'valid' ? [] : [{}],
      },
    },
  });

const nutritionProposal = (
  input: {
    changed?: boolean;
    guardrailStatus?: 'valid' | 'modify' | 'blocked';
    applied?: boolean;
    currentCalories?: number;
    proposedCalories?: number;
  } = {},
): CoachRunWithAgents => {
  const changed = input.changed ?? true;
  const guardrailStatus = input.guardrailStatus ?? 'valid';
  const applied = input.applied ?? false;
  const currentCalories = input.currentCalories ?? 2_400;
  const proposedCalories = input.proposedCalories ?? currentCalories;
  return makeChild({
    id: '55555555-5555-4555-8555-555555555555',
    domain: 'nutrition',
    requestType: 'nutrition_target_proposal',
    status: guardrailStatus === 'blocked' ? 'rejected' : 'completed',
    result: {
      kind: 'nutrition-target-proposal',
      proposal: {
        currentTargets: {
          calories: currentCalories,
          protein: 170,
          carbs: 280,
          fats: 70,
        },
        proposedTargets: {
          calories: proposedCalories,
          protein: 170,
          carbs: changed ? 273 : 280,
          fats: 70,
        },
        changed,
        requiresConfirmation: true,
      },
      guardrail: {
        status: guardrailStatus,
        issues: guardrailStatus === 'valid' ? [] : [{}],
        requiresConfirmation: true,
        approvedForAutomaticApply: false,
      },
      targetId: '66666666-6666-4666-8666-666666666666',
      targetRevision: 12,
      requiresConfirmation: true,
      applied,
    },
  });
};

type SafetyRestrictionFixture = {
  limitationId: string;
  action: 'monitor' | 'reduce_load' | 'avoid_movement' | 'pause_training';
  movementPatterns: string[];
  maximumLoadMultiplier: number;
};

const safety = (
  input: {
    status?: 'ready' | 'modify' | 'needs_input' | 'blocked';
    multiplier?: number;
    restrictions?: SafetyRestrictionFixture[];
  } = {},
): CoachRunWithAgents => {
  const status = input.status ?? 'ready';
  const multiplier = input.multiplier ?? 1;
  const restrictions = input.restrictions ?? [];
  return makeChild({
    id: '77777777-7777-4777-8777-777777777777',
    domain: 'safety_recovery',
    requestType: 'safety_recovery_review',
    status:
      status === 'blocked' || status === 'needs_input'
        ? 'rejected'
        : 'completed',
    result: {
      kind:
        status === 'blocked' || status === 'needs_input'
          ? 'safety-recovery-run-rejected'
          : 'safety-recovery-review',
      readiness: {
        status,
        recommendedLoadMultiplier: multiplier,
        restrictions,
        issues: status === 'ready' ? [] : [{}],
        approvedForAutomaticApply: false,
      },
    },
  });
};

const evaluate = (
  input: {
    strength?: CoachRunWithAgents;
    nutrition?: CoachRunWithAgents;
    safety?: CoachRunWithAgents;
  } = {},
): CombinedCoachProposalReview =>
  evaluateCombinedCoachProposal({
    strength: input.strength ?? strengthProposal(),
    nutrition: input.nutrition ?? nutritionProposal(),
    safety: input.safety ?? safety(),
  });

describe('Combined Coach proposal guardrail', () => {
  it('returns a versioned energy-neutral bundle ready for explicit actions', () => {
    expect(evaluate()).toMatchObject({
      policyVersion: 'combined-coach-proposal-v3',
      status: 'ready',
      strength: {
        status: 'ready',
        proposedTonnage: 660,
        sets: [{ weight: 82.5, reps: 8 }],
      },
      effectiveStrength: {
        policyVersion: 'combined-effective-strength-v1',
        status: 'ready',
        loadMultiplier: 1,
        proposedTonnage: 660,
        effectiveTonnage: 660,
        unresolvedMovementPatterns: [],
        sets: [
          {
            proposedWeight: 82.5,
            maximumAllowedWeight: 82.5,
            effectiveWeight: 82.5,
            reps: 8,
            safetyAdjusted: false,
          },
        ],
        requiresExplicitConfirmation: true,
        automaticApplication: false,
      },
      nutrition: { status: 'ready', changed: true, applied: false },
      nutritionReconciliation: {
        policyVersion: 'combined-nutrition-reconciliation-v1',
        status: 'aligned',
        decision: 'preserve_proposal',
        currentCalories: 2_400,
        proposedCalories: 2_400,
        energyDeltaCalories: 0,
        safetyLoadMultiplier: 1,
        effectiveTrainingLoadRatio: 1,
        reasonCodes: [
          'macro_only_energy_preserved',
          'normal_training_load_observed',
        ],
        approvedForConfirmation: true,
        requiresExplicitConfirmation: true,
        automaticApplication: false,
      },
      safety: {
        status: 'ready',
        recommendedLoadMultiplier: 1,
        restrictions: [],
        restrictionCount: 0,
      },
      pendingActions: ['review_strength_proposal', 'confirm_nutrition_target'],
      issues: [],
      requiresExplicitConfirmation: true,
      automaticApplication: false,
    });
  });

  it('records reduced effective training demand without inventing calorie changes', () => {
    const restriction: SafetyRestrictionFixture = {
      limitationId: '88888888-8888-4888-8888-888888888888',
      action: 'reduce_load',
      movementPatterns: [],
      maximumLoadMultiplier: 0.8,
    };
    expect(
      evaluate({
        safety: safety({
          status: 'modify',
          multiplier: 0.7,
          restrictions: [restriction],
        }),
      }),
    ).toMatchObject({
      status: 'modify',
      maximumStrengthLoadMultiplier: 0.7,
      strengthRequiresSafetyAdjustment: true,
      effectiveStrength: {
        status: 'modify',
        loadMultiplier: 0.7,
        proposedTonnage: 660,
        effectiveTonnage: 462,
        sets: [
          {
            proposedWeight: 82.5,
            maximumAllowedWeight: 57.75,
            effectiveWeight: 57.75,
            safetyAdjusted: true,
          },
        ],
      },
      nutritionReconciliation: {
        status: 'aligned',
        energyDeltaCalories: 0,
        safetyLoadMultiplier: 0.7,
        effectiveTrainingLoadRatio: 0.7,
        reasonCodes: [
          'macro_only_energy_preserved',
          'reduced_training_load_observed',
        ],
        approvedForConfirmation: true,
      },
      safety: { restrictions: [restriction], restrictionCount: 1 },
      pendingActions: [
        'review_strength_proposal',
        'confirm_nutrition_target',
        'apply_safety_load_ceiling',
      ],
      issues: [
        expect.objectContaining({
          code: 'COMBINED_SAFETY_LOAD_CEILING_REQUIRED',
          severity: 'modify',
        }),
      ],
      automaticApplication: false,
    });
  });

  it('holds unknown calorie deltas for review and removes confirmation', () => {
    expect(
      evaluate({
        nutrition: nutritionProposal({ proposedCalories: 2_500 }),
      }),
    ).toMatchObject({
      status: 'modify',
      nutritionReconciliation: {
        status: 'needs_review',
        decision: 'hold_for_review',
        currentCalories: 2_400,
        proposedCalories: 2_500,
        energyDeltaCalories: 100,
        reasonCodes: [
          'energy_change_policy_unavailable',
          'normal_training_load_observed',
        ],
        approvedForConfirmation: false,
      },
      pendingActions: ['review_strength_proposal'],
      issues: expect.arrayContaining([
        expect.objectContaining({
          code: 'COMBINED_NUTRITION_ENERGY_CHANGE_REVIEW_REQUIRED',
          severity: 'modify',
        }),
      ]),
    });
  });

  it('fails closed when avoid_movement cannot be mapped to exercises', () => {
    expect(
      evaluate({
        safety: safety({
          status: 'modify',
          restrictions: [
            {
              limitationId: '99999999-9999-4999-8999-999999999999',
              action: 'avoid_movement',
              movementPatterns: ['deep_knee_flexion'],
              maximumLoadMultiplier: 0,
            },
          ],
        }),
      }),
    ).toMatchObject({
      status: 'blocked',
      effectiveStrength: {
        status: 'blocked',
        sets: [],
        effectiveTonnage: null,
        unresolvedMovementPatterns: ['deep_knee_flexion'],
      },
      nutritionReconciliation: {
        status: 'blocked',
        decision: 'blocked',
        approvedForConfirmation: false,
      },
      pendingActions: [
        'review_strength_proposal',
        'resolve_movement_restrictions',
      ],
      issues: expect.arrayContaining([
        expect.objectContaining({
          code: 'COMBINED_MOVEMENT_RESTRICTION_UNRESOLVED',
          severity: 'hard_block',
        }),
      ]),
    });
  });

  it('omits Nutrition confirmation when targets are unchanged or applied', () => {
    expect(
      evaluate({ nutrition: nutritionProposal({ changed: false }) })
        .pendingActions,
    ).toEqual(['review_strength_proposal']);
    expect(
      evaluate({ nutrition: nutritionProposal({ applied: true }) })
        .pendingActions,
    ).toEqual(['review_strength_proposal']);
  });

  it('returns needs_input when a child proposal cannot be generated', () => {
    const rejectedStrength = makeChild({
      id: '22222222-2222-4222-8222-222222222222',
      domain: 'strength',
      requestType: 'next_workout_proposal',
      status: 'rejected',
      result: { kind: 'strength-run-rejected' },
    });
    expect(evaluate({ strength: rejectedStrength })).toMatchObject({
      status: 'needs_input',
      strength: { status: 'needs_input', sets: [] },
      effectiveStrength: {
        status: 'needs_input',
        sets: [],
        effectiveTonnage: null,
      },
      nutritionReconciliation: {
        status: 'not_applicable',
        approvedForConfirmation: false,
      },
      issues: expect.arrayContaining([
        expect.objectContaining({
          code: 'COMBINED_STRENGTH_PROPOSAL_INPUT_REQUIRED',
        }),
      ]),
      automaticApplication: false,
    });
  });

  it('fails closed when a child guardrail blocks or Safety pauses training', () => {
    expect(
      evaluate({
        nutrition: nutritionProposal({ guardrailStatus: 'blocked' }),
      }),
    ).toMatchObject({
      status: 'blocked',
      nutrition: { status: 'blocked' },
      nutritionReconciliation: { status: 'blocked' },
      issues: expect.arrayContaining([
        expect.objectContaining({
          code: 'COMBINED_NUTRITION_PROPOSAL_BLOCKED',
        }),
      ]),
    });
    expect(
      evaluate({
        safety: safety({
          status: 'blocked',
          multiplier: 0,
          restrictions: [
            {
              limitationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
              action: 'pause_training',
              movementPatterns: [],
              maximumLoadMultiplier: 0,
            },
          ],
        }),
      }),
    ).toMatchObject({
      status: 'blocked',
      maximumStrengthLoadMultiplier: 0,
      effectiveStrength: { status: 'blocked', sets: [] },
      nutritionReconciliation: { status: 'blocked' },
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'COMBINED_TRAINING_BLOCKED' }),
      ]),
    });
  });

  it('rejects malformed Strength, Nutrition, and Safety contracts', () => {
    const duplicate = strengthProposal();
    if (!duplicate.run.result || !isRecord(duplicate.run.result.proposal)) {
      throw new Error('Missing strength fixture');
    }
    const sets = duplicate.run.result.proposal.sets as Record<
      string,
      unknown
    >[];
    duplicate.run.result.proposal.sets = [sets[0], { ...sets[0] }];
    expect(() => evaluate({ strength: duplicate })).toThrow(
      'Combined strength proposal contains duplicate sourceSetId',
    );

    const invalidNutrition = nutritionProposal();
    if (
      !invalidNutrition.run.result ||
      !isRecord(invalidNutrition.run.result.guardrail)
    ) {
      throw new Error('Missing nutrition fixture');
    }
    invalidNutrition.run.result.guardrail.approvedForAutomaticApply = true;
    expect(() => evaluate({ nutrition: invalidNutrition })).toThrow(
      'Invalid nutrition proposal confirmation boundary',
    );

    const invalidSafety = safety({
      status: 'modify',
      restrictions: [
        {
          limitationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          action: 'avoid_movement',
          movementPatterns: [],
          maximumLoadMultiplier: 0,
        },
      ],
    });
    expect(() => evaluate({ safety: invalidSafety })).toThrow(
      'Combined avoid_movement restriction requires movement patterns',
    );
  });
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
