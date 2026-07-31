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

export const upsertSocialProfileBodySchema = z
  .object({
    username: usernameSchema,
    displayName: z.string().trim().min(1).max(80).nullable().optional(),
    bio: z.string().trim().max(280).nullable().optional(),
    avatarUrl: z.string().url().nullable().optional(),
    visibility: z.enum(['public', 'private']).optional(),
  })
  .strict();
