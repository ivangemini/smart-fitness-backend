import { z } from 'zod';

const operationTypeSchema = z.enum(['create', 'update', 'upsert', 'delete']);

const syncOperationSchema = z
  .object({
    entityType: z.string().trim().min(1).max(96),
    entityId: z.string().uuid(),
    operationType: operationTypeSchema,
    baseRevision: z.coerce.number().int().nonnegative(),
    idempotencyKey: z.string().trim().min(1).max(255),
    payload: z.record(z.string(), z.unknown()).optional(),
  })
  .strip();

export const syncPushBodySchema = z
  .object({
    deviceId: z.string().uuid(),
    clientRevision: z.coerce.number().int().nonnegative(),
    operations: z.array(syncOperationSchema).min(1),
  })
  .strip();

export const syncPullBodySchema = z
  .object({
    deviceId: z.string().uuid(),
    clientRevision: z.coerce.number().int().nonnegative(),
  })
  .strip();

export type SyncPushBody = z.infer<typeof syncPushBodySchema>;
export type SyncPullBody = z.infer<typeof syncPullBodySchema>;
