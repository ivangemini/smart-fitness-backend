import { z } from 'zod';

import { coachQuestionScopeSchema } from './question-router.contract.js';

export const QUESTION_ANSWER_OUTPUT_SCHEMA_VERSION =
  'coach-question-answer-v3' as const;
export const QUESTION_ANSWER_PROMPT_VERSION =
  'coach-question-answer-prompt-v3' as const;

export const coachQuestionAnswerOutputSchema = z
  .object({
    schemaVersion: z.literal(QUESTION_ANSWER_OUTPUT_SCHEMA_VERSION),
    answer: z.string().trim().min(1).max(1_200),
    evidenceScopes: z.array(coachQuestionScopeSchema).min(1).max(5),
    evidenceSummary: z.array(z.string().trim().min(1).max(240)).min(1).max(6),
    caveatCodes: z
      .array(
        z.enum([
          'limited_history',
          'exercise_not_resolved',
          'rpe_data_incomplete',
          'nutrition_logging_incomplete',
          'recovery_checkins_limited',
          'weight_data_limited',
          'labs_history_limited',
          'labs_reference_context_limited',
          'association_not_causation',
          'active_limitation_present',
        ]),
      )
      .max(8),
    dataQuality: z.enum(['sufficient', 'limited']),
    confidence: z.number().finite().min(0).max(1),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (new Set(value.evidenceScopes).size !== value.evidenceScopes.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['evidenceScopes'],
        message: 'evidenceScopes must not contain duplicates',
      });
    }
  });

export type CoachQuestionAnswerOutput = z.infer<
  typeof coachQuestionAnswerOutputSchema
>;
