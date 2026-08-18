import { z } from 'zod';

export const QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION =
  'coach-question-router-v1' as const;
export const QUESTION_ROUTER_PROMPT_VERSION =
  'coach-question-router-prompt-v1' as const;

export const coachQuestionScopeSchema = z.enum([
  'strength',
  'nutrition',
  'safety_recovery',
]);

export const coachQuestionIntentSchema = z.enum([
  'strength_progress',
  'strength_recent_records',
  'nutrition_pattern',
  'recovery_readiness',
  'nutrition_recovery',
  'cross_domain_review',
  'unsupported',
]);

export const coachQuestionUnsupportedReasonSchema = z.enum([
  'labs_context_not_available',
  'body_metrics_context_not_available',
  'outside_coach_scope',
  'insufficient_question_detail',
]);

export const coachQuestionRouterOutputSchema = z
  .object({
    schemaVersion: z.literal(QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION),
    intent: coachQuestionIntentSchema,
    scopes: z.array(coachQuestionScopeSchema).max(3),
    exerciseQuery: z.string().trim().min(1).max(200).nullable(),
    unsupportedReason: coachQuestionUnsupportedReasonSchema.nullable(),
    rationaleCodes: z
      .array(
        z.enum([
          'strength_only',
          'nutrition_only',
          'safety_only',
          'nutrition_and_safety',
          'cross_domain',
          'exercise_named',
          'labs_required',
          'body_metrics_required',
          'question_too_ambiguous',
          'outside_supported_scope',
        ]),
      )
      .min(1)
      .max(6),
  })
  .strict()
  .superRefine((value, ctx) => {
    const uniqueScopes = new Set(value.scopes);
    if (uniqueScopes.size !== value.scopes.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scopes'],
        message: 'scopes must not contain duplicates',
      });
    }

    if (value.intent === 'unsupported') {
      if (value.scopes.length !== 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['scopes'],
          message: 'unsupported questions must not request data scopes',
        });
      }
      if (value.unsupportedReason === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['unsupportedReason'],
          message: 'unsupportedReason is required for unsupported questions',
        });
      }
      return;
    }

    if (value.scopes.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scopes'],
        message: 'supported questions require at least one data scope',
      });
    }
    if (value.unsupportedReason !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unsupportedReason'],
        message: 'supported questions must not set unsupportedReason',
      });
    }
  });

export type CoachQuestionScope = z.infer<typeof coachQuestionScopeSchema>;
export type CoachQuestionIntent = z.infer<typeof coachQuestionIntentSchema>;
export type CoachQuestionRouterOutput = z.infer<
  typeof coachQuestionRouterOutputSchema
>;
