import {
  STRENGTH_AGENT_OUTPUT_SCHEMA_VERSION,
  STRENGTH_AGENT_PROMPT_VERSION,
  strengthAgentOutputSchema,
  type StrengthAgentContext,
  type StrengthAgentOutput,
} from './strength-agent.contract.js';
import type { StructuredSubagentDefinition } from './run-structured-subagent.js';
import {
  toStrengthStrategyValidationIssues,
  validateStrengthStrategyProposal,
} from '../workers/strength-strategy-guardrail.worker.js';

export const STRENGTH_AGENT_NAME = 'strength-strategy-agent';

export const STRENGTH_AGENT_SYSTEM_PROMPT = `You are the narrow Strength Strategy subagent.
Use only the supplied immutable source session, deterministic metrics and policy bounds.
Return exactly one proposed set for every completed source set and reference its sourceSetId.
Do not invent exercises, substitute exercises, rename exercises or change sourceSetId mappings.
Do not calculate or waive volume, weight-change, repetition-change or RPE limits independently.
Keep target RPE on the canonical 6-10 scale in 0.5 increments.
Use the deterministic policy to decide whether each set should decrease, maintain or increase.
Never apply, schedule or activate a workout. Every proposal requires explicit confirmation.
Do not diagnose injury, infer equipment, infer limitations or recommend pharmacology.`;

export const createStrengthAgentDefinition = (
  context: StrengthAgentContext,
): StructuredSubagentDefinition<StrengthAgentOutput> => ({
  name: STRENGTH_AGENT_NAME,
  modelProfile: 'strength',
  schemaVersion: STRENGTH_AGENT_OUTPUT_SCHEMA_VERSION,
  promptVersion: STRENGTH_AGENT_PROMPT_VERSION,
  systemPrompt: STRENGTH_AGENT_SYSTEM_PROMPT,
  outputSchema: strengthAgentOutputSchema,
  maxAttempts: 3,
  validateOutput: (output) =>
    toStrengthStrategyValidationIssues(
      validateStrengthStrategyProposal(context, output),
    ),
});
