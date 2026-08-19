import { z } from 'zod';

export const QUESTION_ROUTER_OUTPUT_SCHEMA_VERSION =
  'coach-question-router-v1' as const;
export const QUESTION_ROUTER_PROMPT_VERSION =
  'coach-question-router-prompt-v3' as const;

export const coachQuestionScopeSchema = z.enum([
  'strength',
  'nutrition',
  'safety_recovery',
  'labs',
  'goal',
]);

export const coachQuestionIntentSchema = z.enum([
  'strength_progress',
  'strength_recent_records',
  'nutrition_pattern',
  'recovery_readiness',
  'nutrition_recovery',
  'labs_overview',
  'labs_marker_history',
  'goal_progress',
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
    scopes: z.array(coachQuestionScopeSchema).max(5),
    exerciseQuery: z.string().trim().min(1).max(200).nullable(),
    labMarkerId: z
      .string()
      .trim()
      .regex(/^[a-z0-9_]{1,128}$/u)
      .nullable()
      .optional(),
    unsupportedReason: coachQuestionUnsupportedReasonSchema.nullable(),
    rationaleCodes: z
      .array(
        z.enum([
          'strength_only',
          'nutrition_only',
          'safety_only',
          'labs_only',
          'goal_only',
          'nutrition_and_safety',
          'cross_domain',
          'exercise_named',
          'lab_marker_named',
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
      if (value.labMarkerId != null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['labMarkerId'],
          message: 'unsupported questions must not request a Lab marker',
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
    if (value.intent === 'labs_marker_history' && !value.labMarkerId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['labMarkerId'],
        message: 'labs_marker_history requires a canonical Lab marker id',
      });
    }
    if (!value.scopes.includes('labs') && value.labMarkerId != null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['labMarkerId'],
        message: 'labMarkerId requires the labs scope',
      });
    }
    if (value.intent === 'goal_progress') {
      if (value.scopes.length !== 1 || value.scopes[0] !== 'goal') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['scopes'],
          message: 'goal_progress requires only the goal scope',
        });
      }
      if (value.exerciseQuery !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['exerciseQuery'],
          message: 'goal_progress must not request an exercise selector',
        });
      }
    }
  });

export type CoachQuestionScope = z.infer<typeof coachQuestionScopeSchema>;
export type CoachQuestionIntent = z.infer<typeof coachQuestionIntentSchema>;
export type CoachQuestionRouterOutput = z.infer<
  typeof coachQuestionRouterOutputSchema
>;
