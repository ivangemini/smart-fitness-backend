import { z } from 'zod';

export const createSocialWorkoutPostBodySchema = z
  .object({
    sourceWorkoutSessionId: z.string().uuid(),
    caption: z.string().trim().max(1000).nullable().optional(),
    idempotencyKey: z.string().trim().min(16).max(128),
    share: z
      .object({
        title: z.boolean(),
        duration: z.boolean(),
        exercises: z.boolean(),
        sets: z.boolean(),
        load: z.boolean(),
        repetitions: z.boolean(),
        rpe: z.boolean(),
        volume: z.boolean(),
      })
      .strict(),
    image: z
      .object({
        schemaVersion: z.literal(1),
        assetId: z.string().uuid(),
        expectedStateVersion: z.number().int().positive(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const socialWorkoutPostParamsSchema = z
  .object({ postId: z.string().uuid() })
  .strict();

export const socialWorkoutPostListParamsSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .regex(/^[A-Za-z0-9_]+$/),
  })
  .strict();

export const socialWorkoutPostListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().trim().min(1).max(512).optional(),
  })
  .strict();
