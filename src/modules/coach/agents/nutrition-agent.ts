import {
  NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION,
  NUTRITION_AGENT_PROMPT_VERSION,
  nutritionAgentOutputSchema,
  type NutritionAgentContext,
  type NutritionAgentOutput,
} from './nutrition-agent.contract.js';
import type { StructuredSubagentDefinition } from './run-structured-subagent.js';
import {
  toNutritionStrategyValidationIssues,
  validateNutritionStrategyProposal,
} from '../workers/nutrition-strategy-guardrail.worker.js';

export const NUTRITION_AGENT_NAME = 'nutrition-strategy-agent';

export const NUTRITION_AGENT_SYSTEM_PROMPT = `You are the narrow Nutrition Strategy subagent.
Use only the supplied deterministic metrics, adherence summary, current target, and policy bounds.
Do not calculate BMR, TDEE, energy ranges, protein floors, fat floors, or policy limits independently.
Return only the structured output requested by the schema.
Keep calorieTarget inside permissibleCalories.
Keep protein and fats inside their deterministic ranges.
Reconcile macro calories with calorieTarget using 4 kcal/g protein, 4 kcal/g carbohydrate, and 9 kcal/g fat.
Respect maximumCalorieChange and adjustment cadence policy.
Never apply or activate a target. Every proposal requires explicit confirmation.
Do not diagnose, prescribe medication, discuss pharmacology, or infer missing user data.`;

export const createNutritionAgentDefinition = (
  context: NutritionAgentContext,
): StructuredSubagentDefinition<NutritionAgentOutput> => ({
  name: NUTRITION_AGENT_NAME,
  modelProfile: 'nutrition',
  schemaVersion: NUTRITION_AGENT_OUTPUT_SCHEMA_VERSION,
  promptVersion: NUTRITION_AGENT_PROMPT_VERSION,
  systemPrompt: NUTRITION_AGENT_SYSTEM_PROMPT,
  outputSchema: nutritionAgentOutputSchema,
  maxAttempts: 3,
  validateOutput: (output) =>
    toNutritionStrategyValidationIssues(
      validateNutritionStrategyProposal(context, output),
    ),
});
