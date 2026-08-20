import { z } from 'zod';

export const adminUsersQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    query: z.string().trim().min(1).max(160).optional(),
    sort: z.enum(['newest', 'oldest']).default('newest'),
    activity: z
      .enum(['all', 'active_session', 'has_workouts', 'no_workouts'])
      .default('all'),
  })
  .strict();

export const adminUserParamsSchema = z
  .object({
    userId: z.string().uuid(),
  })
  .strict();
