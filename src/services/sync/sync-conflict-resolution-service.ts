import { isDeepStrictEqual } from 'node:util';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import type { ConflictRow } from '../../schema/sync/conflicts.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import {
  SYNC_CONFLICT_RESOLUTION_OPERATION_ENTITY,
  SYNC_CONFLICT_RESOLUTION_VERSION,
  syncConflictResolutionInputSchema,
  syncConflictResolutionRequestSnapshotSchema,
  toSyncConflictResolutionRequestSnapshot,
  type SyncConflictResolutionChoice,
  type SyncConflictResolutionInput,
  type SyncConflictResolutionResult,
} from './sync-conflict-resolution-contract.js';
import {
  applyRoutedSyncEntityOperation,
  validateRoutedSyncEntityOperation,
} from './sync-operation-router.js';

export type SyncConflictResolutionService = {
  resolve(
    userId: string,
    input: unknown,
  ): Promise<SyncConflictResolutionResult>;
};

const forbiddenOwnershipKeys = ['userId', 'ownerId', 'accountId'] as const;

const inferOperationType = (
  payload: Record<string, unknown> | null,
): 'upsert' | 'delete' => (payload === null ? 'delete' : 'upsert');

const hasForbiddenOwnershipField = (
  payload: Record<string, unknown> | null,
): boolean =>
  payload !== null &&
  forbiddenOwnershipKeys.some((key) =>
    Object.prototype.hasOwnProperty.call(payload, key),
  );

const isUserResolvableDeleteConflict = (conflict: ConflictRow): boolean =>
  conflict.conflictType === 'revision_mismatch' &&
  ((conflict.localPayload === null && conflict.remotePayload !== null) ||
    (conflict.localPayload !== null && conflict.remotePayload === null));

const chosenPayload = (
  conflict: ConflictRow,
  choice: SyncConflictResolutionChoice,
): Record<string, unknown> | null =>
  choice === 'keep_local'
    ? (conflict.localPayload ?? null)
    : (conflict.remotePayload ?? null);

const toResult = (
  conflict: ConflictRow,
  choice: SyncConflictResolutionChoice,
  duplicate: boolean,
): SyncConflictResolutionResult => {
  if (conflict.status !== 'resolved' || conflict.resolvedAt === null) {
    throw new AppError(
      409,
      'SYNC_CONFLICT_STALE',
      'Conflict resolution state is not authoritative',
    );
  }

  return {
    schemaVersion: SYNC_CONFLICT_RESOLUTION_VERSION,
    conflictId: conflict.id,
    entityType: conflict.entityType,
    entityId: conflict.entityId,
    status: 'resolved',
    choice,
    revision: Number(conflict.revision),
    resolvedPayload: conflict.resolvedPayload ?? null,
    resolvedAt: conflict.resolvedAt.toISOString(),
    duplicate,
  };
};

const assertEquivalentResolutionReplay = (
  operation: SyncOperationRow,
  input: SyncConflictResolutionInput,
): void => {
  const snapshot = syncConflictResolutionRequestSnapshotSchema.safeParse(
    operation.payload,
  );
  const expected = toSyncConflictResolutionRequestSnapshot(input);
  if (
    operation.entityType !== SYNC_CONFLICT_RESOLUTION_OPERATION_ENTITY ||
    operation.entityId !== input.conflictId ||
    operation.operationType !== 'upsert' ||
    operation.status !== 'applied' ||
    Number(operation.baseRevision) !== input.expectedConflictRevision ||
    !snapshot.success ||
    !isDeepStrictEqual(snapshot.data, expected)
  ) {
    throw new AppError(
      409,
      'SYNC_CONFLICT_IDEMPOTENCY_KEY_REUSE',
      'Conflict resolution idempotency key was reused for another request',
    );
  }
};

const assertAuthoritativeRemote = (
  conflict: ConflictRow,
  latest: SyncOperationRow | null,
  input: SyncConflictResolutionInput,
): SyncOperationRow => {
  if (
    conflict.remoteRevision === null ||
    Number(conflict.remoteRevision) !== input.expectedRemoteRevision ||
    latest === null ||
    Number(latest.revision) !== input.expectedRemoteRevision ||
    latest.entityType !== conflict.entityType ||
    latest.entityId !== conflict.entityId ||
    latest.operationType !== inferOperationType(conflict.remotePayload ?? null) ||
    !isDeepStrictEqual(latest.payload ?? null, conflict.remotePayload ?? null)
  ) {
    throw new AppError(
      409,
      'SYNC_CONFLICT_STALE',
      'Authoritative entity revision changed before conflict resolution',
      {
        conflictId: input.conflictId,
        expectedRemoteRevision: input.expectedRemoteRevision,
      },
    );
  }
  return latest;
};

const assertPendingResolvableConflict = (
  conflict: ConflictRow | null,
  input: SyncConflictResolutionInput,
): ConflictRow => {
  if (!conflict) {
    throw new AppError(
      404,
      'SYNC_CONFLICT_NOT_FOUND',
      'Sync conflict was not found',
    );
  }
  if (conflict.status !== 'pending') {
    throw new AppError(
      409,
      'SYNC_CONFLICT_ALREADY_RESOLVED',
      'Sync conflict is no longer pending',
      { conflictId: input.conflictId },
    );
  }
  if (Number(conflict.revision) !== input.expectedConflictRevision) {
    throw new AppError(
      409,
      'SYNC_CONFLICT_STALE',
      'Sync conflict revision changed before resolution',
      {
        conflictId: input.conflictId,
        expectedConflictRevision: input.expectedConflictRevision,
      },
    );
  }
  if (!isUserResolvableDeleteConflict(conflict)) {
    throw new AppError(
      409,
      'SYNC_CONFLICT_NOT_USER_RESOLVABLE',
      'Sync conflict does not support an explicit user choice',
      { conflictId: input.conflictId },
    );
  }
  return conflict;
};

export const createSyncConflictResolutionService = (
  db: Database,
): SyncConflictResolutionService => {
  const repositories = createRepositoryLayer(db);

  return {
    resolve: async (
      userId: string,
      rawInput: unknown,
    ): Promise<SyncConflictResolutionResult> => {
      const input = syncConflictResolutionInputSchema.parse(rawInput);
      const device = await repositories.devices.getById(input.deviceId);
      if (!device) {
        throw new AppError(
          404,
          'SYNC_DEVICE_NOT_FOUND',
          'Device not found',
          { deviceId: input.deviceId },
        );
      }
      if (device.userId !== userId) {
        throw new AppError(
          403,
          'SYNC_OWNERSHIP_VIOLATION',
          'Device does not belong to the authenticated user',
        );
      }

      const existing = await repositories.sync.findOperationByIdempotencyKey(
        userId,
        input.idempotencyKey,
      );
      if (existing) {
        assertEquivalentResolutionReplay(existing, input);
        const conflict = await repositories.sync.getOwnedConflictById(
          userId,
          input.conflictId,
        );
        if (
          !conflict ||
          conflict.resolutionStrategy !== input.choice ||
          Number(conflict.revision) !== Number(existing.revision)
        ) {
          throw new AppError(
            409,
            'SYNC_CONFLICT_STALE',
            'Conflict resolution replay does not match authoritative state',
          );
        }
        return toResult(conflict, input.choice, true);
      }

      return repositories.runInTransaction(async (txRepositories) => {
        await txRepositories.sync.lockUserRevision(userId);

        const replay = await txRepositories.sync.findOperationByIdempotencyKey(
          userId,
          input.idempotencyKey,
        );
        if (replay) {
          assertEquivalentResolutionReplay(replay, input);
          const conflict = await txRepositories.sync.getOwnedConflictById(
            userId,
            input.conflictId,
          );
          if (
            !conflict ||
            conflict.resolutionStrategy !== input.choice ||
            Number(conflict.revision) !== Number(replay.revision)
          ) {
            throw new AppError(
              409,
              'SYNC_CONFLICT_STALE',
              'Conflict resolution replay does not match authoritative state',
            );
          }
          return toResult(conflict, input.choice, true);
        }

        const conflict = assertPendingResolvableConflict(
          await txRepositories.sync.getOwnedConflictById(
            userId,
            input.conflictId,
          ),
          input,
        );
        assertAuthoritativeRemote(
          conflict,
          await txRepositories.sync.getLatestAppliedOperationForEntity(
            userId,
            conflict.entityType,
            conflict.entityId,
          ),
          input,
        );

        const resolvedPayload = chosenPayload(conflict, input.choice);
        if (hasForbiddenOwnershipField(resolvedPayload)) {
          throw new AppError(
            403,
            'SYNC_OWNERSHIP_VIOLATION',
            'Conflict payload contains ownership fields',
          );
        }

        const resolvedOperation: SyncOperationInput = {
          entityType: conflict.entityType,
          entityId: conflict.entityId,
          operationType: inferOperationType(resolvedPayload),
          baseRevision: input.expectedRemoteRevision,
          idempotencyKey: input.idempotencyKey,
          ...(resolvedPayload === null ? {} : { payload: resolvedPayload }),
        };
        validateRoutedSyncEntityOperation(resolvedOperation);

        const currentServerRevision = Number(
          await txRepositories.sync.getServerRevision(userId),
        );
        const revision = currentServerRevision + 1;
        const resolvedAt = new Date();

        if (input.choice === 'keep_local') {
          await applyRoutedSyncEntityOperation(
            txRepositories,
            userId,
            device.id,
            revision,
            resolvedOperation,
            resolvedAt,
          );
        }

        const operation = await txRepositories.sync.createOperation({
          userId,
          deviceId: device.id,
          entityType: SYNC_CONFLICT_RESOLUTION_OPERATION_ENTITY,
          entityId: conflict.id,
          operationType: 'upsert',
          status: 'applied',
          baseRevision: input.expectedConflictRevision,
          revision,
          payload: toSyncConflictResolutionRequestSnapshot(input),
          idempotencyKey: input.idempotencyKey,
          appliedAt: resolvedAt,
        });
        if (Number(operation.revision) !== revision) {
          throw new AppError(
            409,
            'SYNC_CONFLICT_STALE',
            'Conflict resolution operation was not committed at the expected revision',
          );
        }

        const resolved = await txRepositories.sync.resolveOwnedConflict({
          userId,
          conflictId: conflict.id,
          expectedConflictRevision: input.expectedConflictRevision,
          expectedRemoteRevision: input.expectedRemoteRevision,
          resolvedPayload,
          resolutionStrategy: input.choice,
          revision,
          resolvedAt,
        });
        if (!resolved) {
          throw new AppError(
            409,
            'SYNC_CONFLICT_STALE',
            'Sync conflict changed before resolution completed',
          );
        }

        return toResult(resolved, input.choice, false);
      });
    },
  };
};
