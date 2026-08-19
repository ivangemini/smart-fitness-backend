import type { StructuredSubagentDefinition } from './run-structured-subagent.js';
import {
  QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
  QUESTION_ROUTER_PROMPT_VERSION,
  coachQuestionRouterOutputSchema,
  type CoachQuestionRouterOutput,
} from './question-router.contract.js';

export const QUESTION_ROUTER_AGENT_NAME = 'coach-question-router' as const;

export const QUESTION_ROUTER_SYSTEM_PROMPT = [
  'You route a Smart Fitness Coach question to the minimum data scopes needed to answer it.',
  'You receive only the user question and the list of currently available server scopes. Do not answer the question.',
  'Choose the smallest possible subset of: strength, nutrition, safety_recovery, labs, goal.',
  'Use strength for workout performance, exercise progression, plateaus, recent strength records, sets, reps, weight, or recorded RPE.',
  'Use nutrition for calorie, protein, macro, or logged-diet patterns.',
  'Use safety_recovery for recovery/readiness context that depends on check-ins or active limitations.',
  'Use goal only when the question explicitly asks about progress toward the saved fitness goal, target weight, saved weekly weight-change target, or planned training-days target.',
  'Goal scope already contains bounded recorded weight-trend and completed-training-day facts. Do not add strength or nutrition merely to answer a general saved-goal progress question.',
  'If the user explicitly asks why goal progress changed or connects it to diet, strength, or recovery, use the minimum additional supported scopes and cross_domain_review instead of goal_progress.',
  'Use labs only for confirmed structured laboratory facts or their recorded history. Never request raw documents, extraction drafts, or provider payloads.',
  'Use labs_overview for a descriptive overview of confirmed markers. Use labs_marker_history only when the user clearly names one marker.',
  'For labs_marker_history, set labMarkerId to a conservative canonical lowercase snake_case marker id only when it can be derived directly from the named marker; otherwise return insufficient_question_detail. Do not invent aliases.',
  'Use nutrition_recovery with nutrition and safety_recovery when the question explicitly connects diet with recovery/readiness.',
  'Use goal_progress only with the goal scope and no exerciseQuery when a saved-goal progress question can be answered from goal facts alone.',
  'Use cross_domain_review only when the question genuinely needs more than one supported domain and no narrower intent fits.',
  'If the question requires body measurements or weight-trend context outside strength or an explicit saved-goal question, return unsupported with body_metrics_context_not_available and no scopes.',
  'If the question is unrelated to supported fitness coaching, return unsupported with outside_coach_scope and no scopes.',
  'If the question is too vague to choose a safe minimal scope, return unsupported with insufficient_question_detail and no scopes.',
  'Extract exerciseQuery only when the user clearly names an exercise. Preserve the user-facing exercise text; do not invent an exercise.',
  'Set labMarkerId to null for every route that does not use a specific Lab marker.',
  'Never broaden scopes just because additional data could be interesting.',
].join('\n');

export const createQuestionRouterAgentDefinition =
  (): StructuredSubagentDefinition<CoachQuestionRouterOutput> => ({
    name: QUESTION_ROUTER_AGENT_NAME,
    modelProfile: 'combined',
    schemaVersion: QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION,
    promptVersion: QUESTION_ROUTER_PROMPT_VERSION,
    systemPrompt: QUESTION_ROUTER_SYSTEM_PROMPT,
    outputSchema: coachQuestionRouterOutputSchema,
    maxAttempts: 2,
  });
