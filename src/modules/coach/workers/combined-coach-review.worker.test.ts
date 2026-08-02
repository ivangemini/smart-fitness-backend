import { describe, expect, it } from 'vitest';

import type { CoachRunWithAgents } from '../../../repositories/index.js';
import {
  evaluateCombinedCoachReview,
  type CombinedCoachReview,
} from './combined-coach-review.worker.js';

const userId = '11111111-1111-4111-8111-111111111111';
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

const strengthReady = (): CoachRunWithAgents =>
  makeChild({
    id: '22222222-2222-4222-8222-222222222222',
    domain: 'strength',
    requestType: 'session_review',
    result: {
      kind: 'strength-session-review',
      primarySessionId: '33333333-3333-4333-8333-333333333333',
      metrics: {
        completedSets: 8,
        totalReps: 64,
        totalTonnage: 5_120,
        averageActualRpe: 8,
      },
    },
  });

const nutritionReady = (coveragePercent = 100): CoachRunWithAgents =>
  makeChild({
    id: '44444444-4444-4444-8444-444444444444',
    domain: 'nutrition',
    requestType: 'nutrition_review',
    result: {
      kind: 'nutrition-review',
      metrics: {
        dataCompleteness: { trackedDays: 7, coveragePercent },
        averages: {
          perTrackedDay: {
            calories: 2_450,
            protein: 175,
            carbs: 280,
            fats: 70,
          },
        },
      },
      agentReadiness: { status: 'ready' },
      targetAvailable: true,
    },
  });

const safety = (
  status: 'ready' | 'modify' | 'needs_input' | 'blocked',
  multiplier = 1,
): CoachRunWithAgents =>
  makeChild({
    id: '55555555-5555-4555-8555-555555555555',
    domain: 'safety_recovery',
    requestType: 'safety_recovery_review',
    status:
      status === 'needs_input' || status === 'blocked'
        ? 'rejected'
        : 'completed',
    result: {
      kind:
        status === 'needs_input' || status === 'blocked'
          ? 'safety-recovery-run-rejected'
          : 'safety-recovery-review',
      readiness: {
        status,
        recommendedLoadMultiplier: multiplier,
        restrictions: status === 'modify' || status === 'blocked' ? [{}] : [],
        issues: status === 'ready' ? [] : [{}],
      },
    },
  });

const evaluate = (
  input: {
    strength?: CoachRunWithAgents;
    nutrition?: CoachRunWithAgents;
    safety?: CoachRunWithAgents;
  } = {},
): CombinedCoachReview =>
  evaluateCombinedCoachReview({
    strength: input.strength ?? strengthReady(),
    nutrition: input.nutrition ?? nutritionReady(),
    safety: input.safety ?? safety('ready'),
  });

describe('Combined Coach review worker', () => {
  it('returns ready only when all three deterministic domains are ready', () => {
    expect(evaluate()).toEqual({
      policyVersion: 'combined-coach-review-v1',
      status: 'ready',
      strength: {
        runId: '22222222-2222-4222-8222-222222222222',
        status: 'ready',
        completedSets: 8,
        totalReps: 64,
        totalTonnage: 5_120,
        averageActualRpe: 8,
        primarySessionId: '33333333-3333-4333-8333-333333333333',
      },
      nutrition: {
        runId: '44444444-4444-4444-8444-444444444444',
        status: 'ready',
        trackedDays: 7,
        coveragePercent: 100,
        averageCaloriesPerTrackedDay: 2_450,
        averageProteinPerTrackedDay: 175,
        targetAvailable: true,
        agentReadiness: 'ready',
      },
      safety: {
        runId: '55555555-5555-4555-8555-555555555555',
        status: 'ready',
        recommendedLoadMultiplier: 1,
        restrictionCount: 0,
        issueCount: 0,
      },
      issues: [],
      automaticApplication: false,
    });
  });

  it('uses Safety modification as the combined load boundary', () => {
    expect(evaluate({ safety: safety('modify', 0.7) })).toMatchObject({
      status: 'modify',
      safety: {
        status: 'modify',
        recommendedLoadMultiplier: 0.7,
        restrictionCount: 1,
      },
      issues: [
        {
          code: 'COMBINED_TRAINING_MODIFICATION_REQUIRED',
          severity: 'modify',
          domain: 'safety_recovery',
        },
      ],
      automaticApplication: false,
    });
  });

  it('prioritizes an explicit Safety hard block over missing domain inputs', () => {
    const strengthRejected = makeChild({
      id: '22222222-2222-4222-8222-222222222222',
      domain: 'strength',
      requestType: 'session_review',
      status: 'rejected',
      result: { kind: 'strength-run-rejected' },
    });
    expect(
      evaluate({
        strength: strengthRejected,
        safety: safety('blocked', 0),
      }),
    ).toMatchObject({
      status: 'blocked',
      strength: { status: 'needs_input' },
      safety: { status: 'blocked', recommendedLoadMultiplier: 0 },
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'COMBINED_STRENGTH_INPUT_REQUIRED' }),
        expect.objectContaining({ code: 'COMBINED_TRAINING_BLOCKED' }),
      ]),
    });
  });

  it('returns needs_input for incomplete Nutrition or recovery context', () => {
    const nutritionNeedsInput = nutritionReady();
    if (!nutritionNeedsInput.run.result)
      throw new Error('Missing nutrition fixture');
    nutritionNeedsInput.run.result.agentReadiness = { status: 'needs_input' };

    expect(
      evaluate({
        nutrition: nutritionNeedsInput,
        safety: safety('needs_input'),
      }),
    ).toMatchObject({
      status: 'needs_input',
      nutrition: { status: 'needs_input' },
      safety: { status: 'needs_input' },
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'COMBINED_NUTRITION_INPUT_REQUIRED' }),
        expect.objectContaining({ code: 'COMBINED_RECOVERY_INPUT_REQUIRED' }),
      ]),
    });
  });

  it('preserves partial nutrition coverage as a warning without blocking the review', () => {
    expect(evaluate({ nutrition: nutritionReady(71.43) })).toMatchObject({
      status: 'ready',
      issues: [
        {
          code: 'COMBINED_NUTRITION_COVERAGE_PARTIAL',
          severity: 'warning',
          domain: 'nutrition',
        },
      ],
    });
  });

  it('fails closed on malformed child output or an invalid load multiplier', () => {
    const malformedStrength = strengthReady();
    if (!malformedStrength.run.result)
      throw new Error('Missing strength fixture');
    malformedStrength.run.result.metrics = { completedSets: '8' };
    expect(() => evaluate({ strength: malformedStrength })).toThrow(
      'Invalid combined review field: strength.completedSets',
    );
    expect(() => evaluate({ safety: safety('modify', 1.2) })).toThrow(
      'Invalid safety recovery load multiplier',
    );
  });
});
