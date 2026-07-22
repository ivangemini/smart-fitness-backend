import { z } from 'zod';

export const startStrengthCoachRunBodySchema = z
  .object({
    requestType: z.enum(['session_review', 'next_workout_proposal']).default('next_workout_proposal'),
    requestedSessionId: z.string().uuid().optional(),
    historyLimit: z.coerce.number().int().min(1).max(20).optional(),
    idempotencyKey: z.string().trim().min(1).max(200).optional(),
  })
  .strip();

export const coachRunParamsSchema = z
  .object({
    runId: z.string().uuid(),
  })
  .strip();

export type StartStrengthCoachRunBody = z.infer<typeof startStrengthCoachRunBodySchema>;
export type CoachRunParams = z.infer<typeof coachRunParamsSchema>;
