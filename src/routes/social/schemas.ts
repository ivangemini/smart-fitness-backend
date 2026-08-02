import { z } from 'zod';

const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(30)
  .regex(/^[A-Za-z0-9_]+$/);

export const socialProfileParamsSchema = z
  .object({ username: usernameSchema })
  .strict();

export const socialRelationshipListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().trim().min(1).max(512).optional(),
  })
  .strict();

export const upsertSocialProfileBodySchema = z
  .object({
    username: usernameSchema,
    displayName: z.string().trim().min(1).max(80).optional(),
    bio: z.string().trim().max(280).nullable().optional(),
    visibility: z.enum(['public', 'private']).optional(),
  })
  .strict();

export const bindSocialProfileAvatarBodySchema = z
  .object({
    schemaVersion: z.literal(1),
    assetId: z.string().uuid(),
    expectedStateVersion: z.number().int().positive(),
  })
  .strict();
