import { describe, expect, it } from 'vitest';

import type { CoachRunWithAgents } from '../../../repositories/index.js';
import { evaluateCombinedCoachReview } from './combined-coach-review.worker.js';

const userId = '11111111-1111-4111-8111-111111111111';
const timestamp = new Date('2026-07-23T12:00:00.000Z');

const makeChild = (input: {
  id: string;
  domain: 'strength' | 'nutrition' | 'safety_recovery';
  requestType: 'session_review' | 'nutrition_review' | 'safety_recovery_review';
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

describe('Combined Coach blocked context', () => {
  it('fails closed when Nutrition Agent readiness is blocked', () => {
    const review = evaluateCombinedCoachReview({
      strength: makeChild({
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
      }),
      nutrition: makeChild({
        id: '44444444-4444-4444-8444-444444444444',
        domain: 'nutrition',
        requestType: 'nutrition_review',
        result: {
          kind: 'nutrition-review',
          metrics: {
            dataCompleteness: { trackedDays: 7, coveragePercent: 100 },
            averages: {
              perTrackedDay: {
                calories: 2_400,
                protein: 170,
              },
            },
          },
          agentReadiness: { status: 'blocked' },
          targetAvailable: true,
        },
      }),
      safety: makeChild({
        id: '55555555-5555-4555-8555-555555555555',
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
      }),
    });

    expect(review).toMatchObject({
      status: 'blocked',
      nutrition: {
        status: 'blocked',
        agentReadiness: 'blocked',
      },
      issues: [
        {
          code: 'COMBINED_NUTRITION_BLOCKED',
          severity: 'hard_block',
          domain: 'nutrition',
        },
      ],
      automaticApplication: false,
    });
  });
});
