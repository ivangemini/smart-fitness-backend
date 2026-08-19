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
  'Treat missing RPE, missing nutrition logs, missing recovery check-ins, sparse weight history, sparse goal evidence, and sparse Lab history as missing evidence rather than zero or normal values.',
  'For goal evidence, describe the saved goal, target values, recorded weight trend, and completed training-day facts only. Do not invent a goal direction, adherence score, success grade, or target that is not recorded.',
  'Do not treat active training days versus the saved weekly target as a moral or clinical judgment. Describe the recorded counts and their evidence limits.',
  'If goal training evidence says readLimitReached=true, treat the active-day/session counts as potentially incomplete.',
  'For Labs evidence, describe only recorded values, units, reference intervals, semantic states, and time-order changes supplied in the evidence.',
  'Do not diagnose disease, prescribe medication or supplements, recommend treatment, reinterpret raw laboratory documents, or claim that a Lab value caused a symptom or performance change.',
  'A semantic state is application-recorded context, not a diagnosis. State uncertainty when reference context or history is limited.',
  'Do not claim that diet, recovery, pain, laboratory values, or another factor caused a performance change from observational associations alone.',
  'If active limitations or pain-interference evidence is present, keep training guidance conservative and describe the limitation rather than diagnosing it.',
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
