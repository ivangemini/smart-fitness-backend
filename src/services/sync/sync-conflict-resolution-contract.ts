import { z } from 'zod';

export const SYNC_CONFLICT_RESOLUTION_VERSION =
  'smart-fitness.sync-conflict-resolution.v1' as const;
export const SYNC_CONFLICT_RESOLUTION_OPERATION_ENTITY =
  'syncConflictResolution' as const;

export const syncConflictResolutionChoiceSchema = z.enum([
  'keep_local',
  'keep_remote',
]);
export type SyncConflictResolutionChoice = z.infer<
  typeof syncConflictResolutionChoiceSchema
>;

export const syncConflictResolutionInputSchema = z
  .object({
    deviceId: z.string().uuid(),
    conflictId: z.string().uuid(),
    expectedConflictRevision: z.number().int().nonnegative(),
    expectedRemoteRevision: z.number().int().positive(),
    choice: syncConflictResolutionChoiceSchema,
    idempotencyKey: z.string().trim().min(1).max(255),
  })
  .strict();
export type SyncConflictResolutionInput = z.infer<
  typeof syncConflictResolutionInputSchema
>;

export const syncConflictResolutionRequestSnapshotSchema = z
  .object({
    schemaVersion: z.literal(SYNC_CONFLICT_RESOLUTION_VERSION),
    conflictId: z.string().uuid(),
    expectedConflictRevision: z.number().int().nonnegative(),
    expectedRemoteRevision: z.number().int().positive(),
    choice: syncConflictResolutionChoiceSchema,
  })
  .strict();
export type SyncConflictResolutionRequestSnapshot = z.infer<
  typeof syncConflictResolutionRequestSnapshotSchema
>;

export type SyncConflictResolutionResult = {
  schemaVersion: typeof SYNC_CONFLICT_RESOLUTION_VERSION;
  conflictId: string;
  entityType: string;
  entityId: string;
  status: 'resolved';
  choice: SyncConflictResolutionChoice;
  revision: number;
  resolvedPayload: Record<string, unknown> | null;
  resolvedAt: string;
  duplicate: boolean;
};

export const toSyncConflictResolutionRequestSnapshot = (
  input: SyncConflictResolutionInput,
): SyncConflictResolutionRequestSnapshot => ({
  schemaVersion: SYNC_CONFLICT_RESOLUTION_VERSION,
  conflictId: input.conflictId,
  expectedConflictRevision: input.expectedConflictRevision,
  expectedRemoteRevision: input.expectedRemoteRevision,
  choice: input.choice,
});
