import { isAppError } from '../../lib/errors.js';
import {
  NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION,
  NUTRITION_AGENT_PROMPT_VERSION,
  StructuredSubagentRejectedError,
} from '../../modules/coach/agents/index.js';
import { NUTRITION_CONTEXT_SCHEMA_VERSION } from '../../modules/coach/context/nutrition-context-builder.js';
import { NUTRITION_ENERGY_POLICY_VERSION } from '../../modules/coach/workers/nutrition-energy.worker.js';
import { NUTRITION_AGENT_READINESS_POLICY_VERSION } from '../../modules/coach/workers/nutrition-agent-readiness.worker.js';
import {
  NUTRITION_MATH_POLICY_VERSION,
  type NutritionTotals,
} from '../../modules/coach/workers/nutrition-math.worker.js';
import { NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION } from '../../modules/coach/workers/nutrition-strategy-guardrail.worker.js';
import {
  NUTRITION_TARGET_PROPOSAL_POLICY_VERSION,
  NutritionTargetProposalRejectedError,
} from '../../modules/coach/workers/nutrition-target-proposal.worker.js';
import { NUTRITION_TARGET_GUARDRAIL_POLICY_VERSION } from '../../modules/coach/workers/nutrition-target-guardrail.worker.js';
import type {
  CoachRunError,
  CoachRunStatus,
} from '../../schema/coach/index.js';

const NUTRITION_CONTEXT_POLICY_VERSION = `nutrition-context-v${NUTRITION_CONTEXT_SCHEMA_VERSION}`;

export const createNutritionCoachPolicyVersions = (): Record<
  string,
  string
> => ({
  context: NUTRITION_CONTEXT_POLICY_VERSION,
  math: NUTRITION_MATH_POLICY_VERSION,
  readiness: NUTRITION_AGENT_READINESS_POLICY_VERSION,
  energy: NUTRITION_ENERGY_POLICY_VERSION,
  strategyAgentSchema: NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION,
  strategyAgentPrompt: NUTRITION_AGENT_PROMPT_VERSION,
  strategyGuardrail: NUTRITION_STRATEGY_GUARDRAIL_POLICY_VERSION,
  proposal: NUTRITION_TARGET_PROPOSAL_POLICY_VERSION,
  guardrail: NUTRITION_TARGET_GUARDRAIL_POLICY_VERSION,
});

export const toJsonRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { value };
};

export const toNutritionCoachRunError = (error: unknown): CoachRunError => {
  if (error instanceof NutritionTargetProposalRejectedError) {
    return {
      code: error.code,
      message: error.message,
      details: error.details,
    };
  }
  if (error instanceof StructuredSubagentRejectedError) {
    return {
      code: error.code,
      message: error.message,
      details: {
        agentName: error.agentName,
        attempts: error.attempts,
        issues: error.issues,
        ...(error.provider === undefined ? {} : { provider: error.provider }),
        ...(error.model === undefined ? {} : { model: error.model }),
        latencyMs: error.latencyMs,
        ...(error.usage === undefined ? {} : { usage: error.usage }),
      },
    };
  }
  if (isAppError(error)) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    };
  }
  return {
    code: 'COACH_RUN_FAILED',
    message: error instanceof Error ? error.message : 'Coach run failed',
  };
};

export const assertNutritionCoachRunTransition = (
  current: CoachRunStatus,
  next: CoachRunStatus,
): void => {
  const allowed: Record<CoachRunStatus, readonly CoachRunStatus[]> = {
    queued: ['running', 'failed'],
    running: ['completed', 'rejected', 'failed'],
    completed: [],
    rejected: [],
    failed: [],
  };
  if (!allowed[current].includes(next)) {
    throw new Error(`Invalid coach run transition: ${current} -> ${next}`);
  }
};

export const toNutritionTarget = (target: {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}): NutritionTotals => ({
  calories: target.calories,
  protein: target.protein,
  carbs: target.carbs,
  fats: target.fats,
});
