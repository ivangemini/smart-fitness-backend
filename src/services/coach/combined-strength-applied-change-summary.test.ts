import { describe, expect, it } from 'vitest';

import {
  evaluateCombinedCoachProposal,
  type CombinedCoachProposalReview,
} from '../../modules/coach/workers/combined-coach-proposal.worker.js';
import type { CoachRunWithAgents } from '../../repositories/index.js';
import type { CoachRunRow } from '../../schema/coach/index.js';
import {
  buildCombinedStrengthAppliedChangeSummary,
  combinedStrengthAppliedChangeSummarySchema,
} from './combined-strength-applied-change-summary.js';

const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';
const setId = '33333333-3333-4333-8333-333333333333';
const timestamp = new Date('2026-07-30T12:00:00.000Z');

const makeRun = (input: {
  id: string;
  domain: CoachRunRow['domain'];
  requestType: CoachRunRow['requestType'];
  contextSnapshot?: Record<string, unknown>;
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
  agentRuns: [],
});

const strength = (): CoachRunWithAgents =>
  makeRun({
    id: '44444444-4444-4444-8444-444444444444',
    domain: 'strength',
    requestType: 'next_workout_proposal',
    contextSnapshot: {
      schemaVersion: 1,
      sessions: [
        {
          id: sessionId,
          revision: 7,
          workoutId: 'push-a',
          workoutTitle: 'Push A',
          startedAt: '2026-07-30T10:00:00.000Z',
          finishedAt: '2026-07-30T11:00:00.000Z',
          durationMinutes: 60,
          notes: null,
          sets: [
            {
              id: setId,
              exerciseId: 'bench-press',
              exerciseName: 'Bench Press',
              exerciseOrder: 0,
              setOrder: 0,
              weight: 80,
              reps: 8,
              completed: true,
              targetRpe: 8,
              actualRpe: 7.5,
            },
          ],
        },
      ],
    },
    result: {
      kind: 'strength-next-workout-proposal',
      proposal: {
        sourceSessionId: sessionId,
        sets: [
          {
            sourceSetId: setId,
            exerciseId: 'bench-press',
            exerciseName: 'Bench Press',
            weight: 85,
            reps: 8,
            targetRpe: 8,
            adjustment: 'increase',
          },
        ],
      },
      guardrail: { status: 'valid', proposedTonnage: 680, issues: [] },
    },
  });

const nutrition = (): CoachRunWithAgents =>
  makeRun({
    id: '55555555-5555-4555-8555-555555555555',
    domain: 'nutrition',
    requestType: 'nutrition_target_proposal',
    result: {
      kind: 'nutrition-target-proposal',
      proposal: {
        currentTargets: { calories: 2400, protein: 160, carbs: 280, fats: 70 },
        proposedTargets: { calories: 2400, protein: 160, carbs: 280, fats: 70 },
        changed: false,
        requiresConfirmation: false,
      },
      guardrail: {
        status: 'valid',
        issues: [],
        requiresConfirmation: false,
        approvedForAutomaticApply: false,
      },
      targetId: '66666666-6666-4666-8666-666666666666',
      targetRevision: 4,
      requiresConfirmation: false,
      applied: false,
    },
  });

const safety = (multiplier = 0.8): CoachRunWithAgents =>
  makeRun({
    id: '77777777-7777-4777-8777-777777777777',
    domain: 'safety_recovery',
    requestType: 'safety_recovery_review',
    result: {
      kind: 'safety-recovery-review',
      readiness: {
        status: multiplier < 1 ? 'modify' : 'ready',
        recommendedLoadMultiplier: multiplier,
        restrictions: [],
        issues: multiplier < 1 ? [{}] : [],
        approvedForAutomaticApply: false,
      },
    },
  });

const review = (multiplier = 0.8): CombinedCoachProposalReview =>
  evaluateCombinedCoachProposal({
    strength: strength(),
    nutrition: nutrition(),
    safety: safety(multiplier),
  });

describe('Combined Strength applied change summary', () => {
  it('records the source, proposal, safety ceiling, and effective values without identifiers', () => {
    const summary = buildCombinedStrengthAppliedChangeSummary({
      strength: strength(),
      review: review(),
      sourceSessionId: sessionId,
      sourceSessionRevision: 7,
    });

    expect(summary).toEqual({
      schemaVersion: 1,
      kind: 'combined_strength_template',
      sourceSessionRevision: 7,
      status: 'modify',
      loadMultiplier: 0.8,
      sets: [
        {
          exerciseName: 'Bench Press',
          before: { weight: 80, reps: 8, actualRpe: 7.5 },
          after: {
            proposedWeight: 85,
            maximumAllowedWeight: 64,
            effectiveWeight: 64,
            reps: 8,
            targetRpe: 8,
          },
          safetyAdjusted: true,
          rationaleCode: 'safety_load_ceiling_applied',
        },
      ],
      policyReferences: [
        'combined-coach-proposal-v3',
        'combined-effective-strength-v1',
      ],
    });
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain(sessionId);
    expect(serialized).not.toContain(setId);
    expect(serialized).not.toContain('bench-press');
  });

  it('records an unchanged effective proposal when no Safety ceiling applies', () => {
    const summary = buildCombinedStrengthAppliedChangeSummary({
      strength: strength(),
      review: review(1),
      sourceSessionId: sessionId,
      sourceSessionRevision: 7,
    });

    expect(summary.sets[0]).toMatchObject({
      safetyAdjusted: false,
      rationaleCode: 'strength_proposal_preserved',
      after: {
        proposedWeight: 85,
        maximumAllowedWeight: 85,
        effectiveWeight: 85,
      },
    });
  });

  it('fails closed for a missing source set or unsupported contract value', () => {
    const changedReview = review();
    changedReview.effectiveStrength.sets[0] = {
      ...changedReview.effectiveStrength.sets[0]!,
      sourceSetId: '88888888-8888-4888-8888-888888888888',
    };
    expect(() =>
      buildCombinedStrengthAppliedChangeSummary({
        strength: strength(),
        review: changedReview,
        sourceSessionId: sessionId,
      }),
    ).toThrow();

    const valid = buildCombinedStrengthAppliedChangeSummary({
      strength: strength(),
      review: review(),
      sourceSessionId: sessionId,
    });
    expect(() =>
      combinedStrengthAppliedChangeSummarySchema.parse({
        ...valid,
        sets: [{ ...valid.sets[0], rationaleCode: 'provider_free_text' }],
      }),
    ).toThrow();
  });
});
