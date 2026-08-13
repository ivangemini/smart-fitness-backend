import { z } from 'zod';

export const createSocialStoryBodySchema = z
  .object({
    schemaVersion: z.literal(1),
    idempotencyKey: z.string().trim().min(16).max(128),
    caption: z.string().trim().min(1).max(1000).nullable().optional(),
    overlay: z
      .object({
        schemaVersion: z.literal(1),
        text: z.string().trim().min(1).max(280),
        placement: z.enum(['top', 'center', 'bottom']),
      })
      .strict()
      .nullable()
      .optional(),
    audience: z.enum(['following', 'close_friends']).optional(),
    image: z
      .object({
        schemaVersion: z.literal(1),
        assetId: z.string().uuid(),
        expectedStateVersion: z.number().int().positive(),
      })
      .strict(),
  })
  .strict();

export const socialStoryParamsSchema = z
  .object({ storyId: z.string().uuid() })
  .strict();

export const socialStoryListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().trim().min(1).max(512).optional(),
  })
  .strict();
