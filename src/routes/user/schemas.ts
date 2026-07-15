import { z } from 'zod';

export const updateProfileBodySchema = z
  .object({
    displayName: z.string().trim().min(1).max(160).nullable().optional(),
    avatarUrl: z.string().url().nullable().optional(),
  })
  .strip();

export type UpdateProfileBody = z.infer<typeof updateProfileBodySchema>;
