import { describe, expect, it } from 'vitest';

import { AppError } from '../../lib/errors.js';
import { StructuredSubagentRejectedError } from '../../modules/coach/agents/index.js';
import { NutritionTargetProposalRejectedError } from '../../modules/coach/workers/nutrition-target-proposal.worker.js';

import {
  assertNutritionCoachRunTransition,
  createNutritionCoachPolicyVersions,
  toJsonRecord,
  toNutritionCoachRunError,
  toNutritionTarget,
} from './nutrition-coach-orchestrator-support.js';

describe('nutrition coach orchestrator support', () => {
  it('builds the complete version map used by persisted runs', () => {
    expect(createNutritionCoachPolicyVersions()).toEqual(
      expect.objectContaining({
        context: expect.stringMatching(/^nutrition-context-v\d+$/),
        math: expect.any(String),
        readiness: expect.any(String),
        energy: expect.any(String),
        strategyAgentSchema: expect.any(String),
        strategyAgentPrompt: expect.any(String),
        strategyGuardrail: expect.any(String),
        proposal: expect.any(String),
        guardrail: expect.any(String),
      }),
    );
  });

  it('preserves object results and wraps primitive results', () => {
    expect(toJsonRecord({ ok: true })).toEqual({ ok: true });
    expect(toJsonRecord('value')).toEqual({ value: 'value' });
  });

  it('serializes typed rejection and application errors', () => {
    const currentTargets = { calories: 400, protein: 200, carbs: 0, fats: 0 };
    const proposalError = new NutritionTargetProposalRejectedError(
      currentTargets,
      -400,
    );
    expect(toNutritionCoachRunError(proposalError)).toEqual({
      code: proposalError.code,
      message: proposalError.message,
      details: proposalError.details,
    });

    const appError = new AppError(409, 'REVISION_MISMATCH', 'Conflict', {
      revision: 2,
    });
    expect(toNutritionCoachRunError(appError)).toEqual({
      code: 'REVISION_MISMATCH',
      message: 'Conflict',
      details: { revision: 2 },
    });
  });

  it('serializes structured subagent failures without hidden reasoning', () => {
    const error = new StructuredSubagentRejectedError({
      agentName: 'nutrition-agent',
      attempts: 3,
      issues: [
        {
          path: 'calorieTarget',
          code: 'custom',
          message: 'Out of range',
        },
      ],
    });
    expect(toNutritionCoachRunError(error)).toEqual({
      code: error.code,
      message: error.message,
      details: {
        agentName: error.agentName,
        attempts: error.attempts,
        issues: error.issues,
      },
    });
  });

  it('allows only valid run state transitions', () => {
    expect(() =>
      assertNutritionCoachRunTransition('queued', 'running'),
    ).not.toThrow();
    expect(() =>
      assertNutritionCoachRunTransition('running', 'completed'),
    ).not.toThrow();
    expect(() =>
      assertNutritionCoachRunTransition('completed', 'running'),
    ).toThrow('Invalid coach run transition: completed -> running');
  });

  it('copies nutrition target values into deterministic totals', () => {
    expect(
      toNutritionTarget({ calories: 2400, protein: 180, carbs: 260, fats: 70 }),
    ).toEqual({ calories: 2400, protein: 180, carbs: 260, fats: 70 });
  });
});
