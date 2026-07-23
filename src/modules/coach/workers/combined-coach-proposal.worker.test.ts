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

const nutritionProposal = (input: {
  changed?: boolean;
  guardrailStatus?: 'valid' | 'modify' | 'blocked';
  applied?: boolean;
} = {}): CoachRunWithAgents => {
  const changed = input.changed ?? true;
  const guardrailStatus = input.guardrailStatus ?? 'valid';
  const applied = input.applied ?? false;
  return makeChild({
    id: '55555555-5555-4555-8555-555555555555',
    domain: 'nutrition',
    requestType: 'nutrition_target_proposal',
    status: guardrailStatus === 'blocked' ? 'rejected' : 'completed',
    result: {
      kind: 'nutrition-target-proposal',
      proposal: {
        currentTargets: {
          calories: 2_400,
          protein: 170,
          carbs: 280,
          fats: 70,
        },
        proposedTargets: {
          calories: 2_400,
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

const safety = (
  status: 'ready' | 'modify' | 'needs_input' | 'blocked' = 'ready',
  multiplier = 1,
): CoachRunWithAgents =>
  makeChild({
    id: '77777777-7777-4777-8777-777777777777',
    domain: 'safety_recovery',
    requestType: 'safety_recovery_review',
    status: status === 'blocked' || status === 'needs_input' ? 'rejected' : 'completed',
    result: {
      kind:
        status === 'blocked' || status === 'needs_input'
          ? 'safety-recovery-run-rejected'
          : 'safety-recovery-review',
      readiness: {
        status,
        recommendedLoadMultiplier: multiplier,
        restrictions: status === 'modify' || status === 'blocked' ? [{}] : [],
        issues: status === 'ready' ? [] : [{}],
        approvedForAutomaticApply: false,
      },
    },
  });

const evaluate = (input: {
  strength?: CoachRunWithAgents;
  nutrition?: CoachRunWithAgents;
  safety?: CoachRunWithAgents;
} = {}): CombinedCoachProposalReview =>
  evaluateCombinedCoachProposal({
    strength: input.strength ?? strengthProposal(),
    nutrition: input.nutrition ?? nutritionProposal(),
    safety: input.safety ?? safety(),
  });

describe('Combined Coach proposal guardrail', () => {
  it('returns a read-only ready bundle with explicit pending actions', () => {
    expect(evaluate()).toEqual({
      policyVersion: 'combined-coach-proposal-v1',
      status: 'ready',
      strength: {
        runId: '22222222-2222-4222-8222-222222222222',
        status: 'ready',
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
        proposedTonnage: 660,
        guardrailStatus: 'valid',
      },
      nutrition: {
        runId: '55555555-5555-4555-8555-555555555555',
        status: 'ready',
        targetId: '66666666-6666-4666-8666-666666666666',
        targetRevision: 12,
        currentTargets: {
          calories: 2_400,
          protein: 170,
          carbs: 280,
          fats: 70,
        },
        proposedTargets: {
          calories: 2_400,
          protein: 170,
          carbs: 273,
          fats: 70,
        },
        changed: true,
        guardrailStatus: 'valid',
        requiresConfirmation: true,
        applied: false,
      },
      safety: {
        runId: '77777777-7777-4777-8777-777777777777',
        status: 'ready',
        recommendedLoadMultiplier: 1,
        restrictionCount: 0,
        issueCount: 0,
      },
      maximumStrengthLoadMultiplier: 1,
      strengthRequiresSafetyAdjustment: false,
      pendingActions: [
        'review_strength_proposal',
        'confirm_nutrition_target',
      ],
      issues: [],
      requiresExplicitConfirmation: true,
      automaticApplication: false,
    });
  });

  it('preserves the Safety load ceiling without modifying the Strength proposal', () => {
    expect(evaluate({ safety: safety('modify', 0.7) })).toMatchObject({
      status: 'modify',
      maximumStrengthLoadMultiplier: 0.7,
      strengthRequiresSafetyAdjustment: true,
      strength: {
        sets: [{ weight: 82.5, reps: 8 }],
      },
      pendingActions: [
        'review_strength_proposal',
        'confirm_nutrition_target',
        'apply_safety_load_ceiling',
      ],
      issues: [
        {
          code: 'COMBINED_SAFETY_LOAD_CEILING_REQUIRED',
          severity: 'modify',
          domain: 'safety_recovery',
        },
      ],
      automaticApplication: false,
    });
  });

  it('omits Nutrition confirmation when targets are unchanged or already applied', () => {
    expect(
      evaluate({ nutrition: nutritionProposal({ changed: false }) }).pendingActions,
    ).toEqual(['review_strength_proposal']);
    expect(
      evaluate({ nutrition: nutritionProposal({ applied: true }) }).pendingActions,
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
      evaluate({ nutrition: nutritionProposal({ guardrailStatus: 'blocked' }) }),
    ).toMatchObject({
      status: 'blocked',
      nutrition: { status: 'blocked' },
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'COMBINED_NUTRITION_PROPOSAL_BLOCKED' }),
      ]),
    });
    expect(evaluate({ safety: safety('blocked', 0) })).toMatchObject({
      status: 'blocked',
      maximumStrengthLoadMultiplier: 0,
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'COMBINED_TRAINING_BLOCKED' }),
      ]),
    });
  });

  it('rejects malformed or duplicate Strength sets and invalid automatic apply', () => {
    const duplicate = strengthProposal();
    if (!duplicate.run.result || !isRecord(duplicate.run.result.proposal)) {
      throw new Error('Missing strength fixture');
    }
    const sets = duplicate.run.result.proposal.sets as Record<string, unknown>[];
    duplicate.run.result.proposal.sets = [sets[0], { ...sets[0] }];
    expect(() => evaluate({ strength: duplicate })).toThrow(
      'Combined strength proposal contains duplicate sourceSetId',
    );

    const invalidNutrition = nutritionProposal();
    if (!invalidNutrition.run.result || !isRecord(invalidNutrition.run.result.guardrail)) {
      throw new Error('Missing nutrition fixture');
    }
    invalidNutrition.run.result.guardrail.approvedForAutomaticApply = true;
    expect(() => evaluate({ nutrition: invalidNutrition })).toThrow(
      'Invalid nutrition proposal confirmation boundary',
    );
  });
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
