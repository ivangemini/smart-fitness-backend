import { z } from 'zod';

import { COACH_QUESTION_MAX_LENGTH } from '../../modules/coach/agents/index.js';

export const askCoachQuestionBodySchema = z
  .object({
    question: z.string().trim().min(1).max(COACH_QUESTION_MAX_LENGTH),
  })
  .strict();

export const startStrengthCoachRunBodySchema = z
  .object({
    requestType: z
      .enum([
        'session_review',
        'next_workout_proposal',
        'strength_strategy_proposal',
      ])
      .default('next_workout_proposal'),
    requestedSessionId: z.string().uuid().optional(),
    historyLimit: z.coerce.number().int().min(1).max(20).optional(),
    idempotencyKey: z.string().trim().min(1).max(200).optional(),
  })
  .strip();

export const startNutritionCoachRunBodySchema = z
  .object({
    requestType: z
      .enum([
        'nutrition_review',
        'nutrition_target_proposal',
        'nutrition_strategy_proposal',
      ])
      .default('nutrition_review'),
    lookbackDays: z.coerce.number().int().min(1).max(31).optional(),
    idempotencyKey: z.string().trim().min(1).max(200).optional(),
  })
  .strip();

export const startSafetyRecoveryRunBodySchema = z
  .object({
    requestType: z
      .literal('safety_recovery_review')
      .default('safety_recovery_review'),
    lookbackDays: z.coerce.number().int().min(1).max(31).optional(),
    idempotencyKey: z.string().trim().min(1).max(200).optional(),
  })
  .strip();

export const startCombinedCoachRunBodySchema = z
  .object({
    requestType: z
      .enum(['combined_review', 'combined_proposal_review'])
      .default('combined_review'),
    requestedSessionId: z.string().uuid().optional(),
    strengthHistoryLimit: z.coerce.number().int().min(1).max(20).optional(),
    nutritionLookbackDays: z.coerce.number().int().min(1).max(31).optional(),
    safetyLookbackDays: z.coerce.number().int().min(1).max(31).optional(),
    idempotencyKey: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const coachRunParamsSchema = z
  .object({
    runId: z.string().uuid(),
  })
  .strip();

export const coachRunDetailQuerySchema = z
  .object({
    locale: z.enum(['en', 'ru']).default('en'),
  })
  .strip();

export const coachRunHistoryQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(30),
    domain: z
      .enum(['strength', 'nutrition', 'safety_recovery', 'combined'])
      .optional(),
    status: z
      .enum(['queued', 'running', 'completed', 'rejected', 'failed'])
      .optional(),
  })
  .strip();

export const confirmCoachRunBodySchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(200),
  })
  .strip();

export type AskCoachQuestionBody = z.infer<typeof askCoachQuestionBodySchema>;
export type StartStrengthCoachRunBody = z.infer<
  typeof startStrengthCoachRunBodySchema
>;
export type StartNutritionCoachRunBody = z.infer<
  typeof startNutritionCoachRunBodySchema
>;
export type StartSafetyRecoveryRunBody = z.infer<
  typeof startSafetyRecoveryRunBodySchema
>;
export type StartCombinedCoachRunBody = z.infer<
  typeof startCombinedCoachRunBodySchema
>;
export type CoachRunParams = z.infer<typeof coachRunParamsSchema>;
export type CoachRunDetailQuery = z.infer<typeof coachRunDetailQuerySchema>;
export type CoachRunHistoryQuery = z.infer<typeof coachRunHistoryQuerySchema>;
export type ConfirmCoachRunBody = z.infer<typeof confirmCoachRunBodySchema>;
