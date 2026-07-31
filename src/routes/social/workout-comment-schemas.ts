import { z } from 'zod';

export const createSocialWorkoutCommentBodySchema = z
  .object({
    body: z.string().trim().min(1).max(500),
    idempotencyKey: z.string().trim().min(16).max(128),
  })
  .strict();

export const socialWorkoutCommentParamsSchema = z
  .object({
    postId: z.string().uuid(),
    commentId: z.string().uuid(),
  })
  .strict();

export const socialWorkoutCommentListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().trim().min(1).max(512).optional(),
  })
  .strict();
