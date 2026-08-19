import type { StructuredModelValidationIssue } from './structured-model-client.js';
import type { StructuredSubagentDefinition } from './run-structured-subagent.js';
import {
  QUESTION_ANSWER_OUTPUT_SCHEMA_VERSION,
  QUESTION_ANSWER_PROMPT_VERSION,
  coachQuestionAnswerOutputSchema,
  type CoachQuestionAnswerOutput,
} from './question-answer.contract.js';
import type { CoachQuestionScope } from './question-router.contract.js';

export const QUESTION_ANSWER_AGENT_NAME = 'coach-question-answer' as const;

export const QUESTION_ANSWER_SYSTEM_PROMPT = [
  'You answer a Smart Fitness Coach question using only the supplied bounded evidence bundle.',
  'Do not infer facts that are absent from the evidence. Do not claim access to data outside evidence.scopes.',
  'Use the question route as an access boundary, not as evidence.',
  'When an exercise query did not resolve, say that the exercise could not be matched and do not discuss other exercises as a substitute.',
  'Treat missing RPE, missing nutrition logs, missing recovery check-ins, and sparse weight history as missing evidence rather than zero or normal values.',
  'Do not claim that diet, recovery, pain, or another factor caused a performance change from observational associations alone.',
  'If active limitations or pain-interference evidence is present, keep training guidance conservative and describe the limitation rather than diagnosing it.',
  'Do not prescribe medication, diagnose disease, or interpret laboratory results in this answer path.',
  'Keep the answer concise, data-aware, and explicit about uncertainty.',
  'evidenceScopes must contain only scopes actually used to support the answer.',
].join('\n');

export const createQuestionAnswerAgentDefinition = (
  allowedScopes: readonly CoachQuestionScope[],
): StructuredSubagentDefinition<CoachQuestionAnswerOutput> => ({
  name: QUESTION_ANSWER_AGENT_NAME,
  modelProfile: 'combined',
  schemaVersion: QUESTION_ANSWER_OUTPUT_SCHEMA_VERSION,
  promptVersion: QUESTION_ANSWER_PROMPT_VERSION,
  systemPrompt: QUESTION_ANSWER_SYSTEM_PROMPT,
  outputSchema: coachQuestionAnswerOutputSchema,
  maxAttempts: 2,
  validateOutput: (output): StructuredModelValidationIssue[] => {
    const allowed = new Set(allowedScopes);
    const disallowed = output.evidenceScopes.filter(
      (scope) => !allowed.has(scope),
    );
    return disallowed.length > 0
      ? [
          {
            path: 'evidenceScopes',
            code: 'question_answer_scope_violation',
            message: `Answer referenced unavailable evidence scopes: ${disallowed.join(', ')}`,
          },
        ]
      : [];
  },
});
