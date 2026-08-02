import type { Database } from '../../db/client.js';
import type { DeviceRow } from '../../schema/devices.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import { AppError } from '../../lib/errors.js';
import { CloudConflictResolver } from '../../cloud/index.js';
import type {
  ConflictRecord,
  SyncOperationDto,
  SyncOperationInput,
  SyncPullInput,
  SyncPullResult,
  SyncPushInput,
  SyncPushResult,
  SyncStatusResult,
} from '../../lib/sync.js';
import { toSyncRevision } from '../../lib/sync.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import type { ConflictRow } from '../../schema/sync/conflicts.js';
import { assertEquivalentSyncReplay } from './sync-idempotency.js';
import {
  applyRoutedSyncEntityOperation,
  validateRoutedSyncEntityOperation,
} from './sync-operation-router.js';

export type SyncService = {
  push: (userId: string, input: SyncPushInput) => Promise<SyncPushResult>;
  pull: (userId: string, input: SyncPullInput) => Promise<SyncPullResult>;
  status: (userId: string) => Promise<SyncStatusResult>;
};

const forbiddenOwnershipKeys = ['userId', 'ownerId', 'accountId'] as const;

const toIsoString = (
  value: Date | string | null | undefined,
): string | null => {
  if (value === null || value === undefined) {
    return null;
  }

  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
};

const toOperationDto = (row: SyncOperationRow): SyncOperationDto => ({
  id: row.id,
  entityType: row.entityType,
  entityId: row.entityId,
  operationType: row.operationType as SyncOperationDto['operationType'],
  status: row.status as SyncOperationDto['status'],
  baseRevision: toSyncRevision(row.baseRevision),
  revision: Number(row.revision),
  idempotencyKey: row.idempotencyKey,
  payload: row.payload ?? null,
  error: row.error ?? null,
  appliedAt: row.appliedAt ? row.appliedAt.toISOString() : null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const toConflictDto = (row: ConflictRow): ConflictRecord => ({
  id: row.id,
  userId: row.userId,
  deviceId: row.deviceId ?? null,
  entityType: row.entityType,
  entityId: row.entityId,
  conflictType: row.conflictType,
  status: row.status,
  baseRevision: toSyncRevision(row.baseRevision),
  localRevision: toSyncRevision(row.localRevision),
  remoteRevision: toSyncRevision(row.remoteRevision),
  localPayload: row.localPayload ?? null,
  remotePayload: row.remotePayload ?? null,
  resolvedPayload: row.resolvedPayload ?? null,
  resolutionStrategy: row.resolutionStrategy ?? null,
  reason: row.reason ?? null,
  detectedAt: row.detectedAt.toISOString(),
  resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  revision: Number(row.revision),
});

const hasForbiddenOwnershipField = (
  payload: Record<string, unknown> | undefined,
): boolean =>
  !!payload &&
  forbiddenOwnershipKeys.some((key) =>
    Object.prototype.hasOwnProperty.call(payload, key),
  );

const assertDeviceOwnership = (
  device: DeviceRow | null,
  userId: string,
  deviceId: string,
): DeviceRow => {
  if (!device) {
    throw new AppError(404, 'SYNC_DEVICE_NOT_FOUND', 'Device not found', {
      deviceId,
    });
  }

  if (device.userId !== userId) {
    throw new AppError(
      403,
      'SYNC_OWNERSHIP_VIOLATION',
      'Device does not belong to the authenticated user',
    );
  }

  return device;
};

const dedupeKeys = (operations: SyncOperationInput[]): void => {
  const keys = new Set<string>();
  for (const operation of operations) {
    if (keys.has(operation.idempotencyKey)) {
      throw new AppError(
        400,
        'SYNC_DUPLICATE_IDEMPOTENCY_KEY',
        'Duplicate idempotencyKey in batch',
        { idempotencyKey: operation.idempotencyKey },
      );
    }
    keys.add(operation.idempotencyKey);
  }
};

const validateNewOperation = (
  operation: SyncOperationInput,
  serverRevision: number,
): void => {
  if (hasForbiddenOwnershipField(operation.payload)) {
    throw new AppError(
      403,
      'SYNC_OWNERSHIP_VIOLATION',
      'Operation payload contains ownership fields',
    );
  }

  if (operation.baseRevision > serverRevision) {
    throw new AppError(
      409,
      'SYNC_REVISION_MISMATCH',
      'Operation base revision is ahead of the server',
      {
        entityType: operation.entityType,
        entityId: operation.entityId,
        baseRevision: operation.baseRevision,
        serverRevision,
      },
    );
  }

  validateRoutedSyncEntityOperation(operation);
};

export const createSyncService = (db: Database): SyncService => {
  const repositories = createRepositoryLayer(db);
  const resolver = new CloudConflictResolver();

  return {
    push: async (
      userId: string,
      input: SyncPushInput,
    ): Promise<SyncPushResult> => {
      if (input.operations.length === 0) {
        throw new AppError(
          400,
          'SYNC_EMPTY_BATCH',
          'Sync batch must not be empty',
        );
      }

      dedupeKeys(input.operations);

      const device = assertDeviceOwnership(
        await repositories.devices.getById(input.deviceId),
        userId,
        input.deviceId,
      );
      const serverRevision = Number(
        await repositories.sync.getServerRevision(userId),
      );
      if (input.clientRevision > serverRevision) {
        throw new AppError(
          409,
          'SYNC_REVISION_MISMATCH',
          'Client revision is ahead of the server',
          { clientRevision: input.clientRevision, serverRevision },
        );
      }

      const existingByIdempotency = new Map<string, SyncOperationRow>();
      for (const operation of input.operations) {
        const existing = await repositories.sync.findOperationByIdempotencyKey(
          userId,
          operation.idempotencyKey,
        );
        if (existing) {
          assertEquivalentSyncReplay(existing, operation);
          existingByIdempotency.set(operation.idempotencyKey, existing);
        }
      }

      for (const operation of input.operations) {
        if (!existingByIdempotency.has(operation.idempotencyKey)) {
          validateNewOperation(operation, serverRevision);
        }
      }

      const appliedOperations: SyncOperationDto[] = [];
      const conflicts: ConflictRecord[] = [];
      const duplicateIdempotencyKeys: string[] = [];
      let nextRevision = serverRevision;

      for (const operation of input.operations) {
        const existing = existingByIdempotency.get(operation.idempotencyKey);
        if (existing) {
          duplicateIdempotencyKeys.push(operation.idempotencyKey);
          appliedOperations.push(toOperationDto(existing));
          nextRevision = Math.max(nextRevision, Number(existing.revision));
          continue;
        }

        const transactionResult = await repositories.runInTransaction(
          async (txRepositories) => {
            await txRepositories.sync.lockUserRevision(userId);

            const replay =
              await txRepositories.sync.findOperationByIdempotencyKey(
                userId,
                operation.idempotencyKey,
              );
            if (replay) {
              assertEquivalentSyncReplay(replay, operation);
              return { row: replay, conflict: null, duplicate: true };
            }

            const currentServerRevision = Number(
              await txRepositories.sync.getServerRevision(userId),
            );
            validateNewOperation(operation, currentServerRevision);
            const revision = currentServerRevision + 1;
            const latestEntityOperation =
              await txRepositories.sync.getLatestAppliedOperationForEntity(
                userId,
                operation.entityType,
                operation.entityId,
              );
            const latestEntityRevision = latestEntityOperation
              ? Number(latestEntityOperation.revision)
              : 0;
            const staleRevision =
              operation.baseRevision !== latestEntityRevision;
            const appliedAt = new Date();
            const status = staleRevision ? 'conflict' : 'applied';
            const error = staleRevision
              ? {
                  code: 'SYNC_REVISION_MISMATCH',
                  message:
                    'Entity base revision does not match the latest server revision',
                  clientRevision: input.clientRevision,
                  serverRevision: currentServerRevision,
                  baseRevision: operation.baseRevision,
                  remoteRevision: latestEntityRevision,
                }
              : null;

            if (!staleRevision) {
              await applyRoutedSyncEntityOperation(
                txRepositories,
                userId,
                device.id,
                revision,
                operation,
                appliedAt,
              );
            }

            const row = await txRepositories.sync.createOperation({
              userId,
              deviceId: device.id,
              entityType: operation.entityType,
              entityId: operation.entityId,
              operationType: operation.operationType,
              status,
              baseRevision: operation.baseRevision,
              revision,
              payload: operation.payload ?? null,
              error,
              idempotencyKey: operation.idempotencyKey,
              appliedAt: staleRevision ? null : appliedAt,
            });

            if (!staleRevision) {
              return { row, conflict: null, duplicate: false };
            }

            const conflictDraft = resolver.createConflictRecord(
              {
                userId,
                deviceId: device.id,
                entityType: operation.entityType,
                entityId: operation.entityId,
                baseRevision: operation.baseRevision,
                localRevision: operation.baseRevision,
                remoteRevision: latestEntityRevision,
                localPayload: operation.payload ?? null,
                remotePayload: latestEntityOperation?.payload ?? null,
                reason:
                  'Entity base revision does not match the latest server revision',
              },
              revision,
            );
            const conflict = await txRepositories.sync.createConflict({
              userId,
              deviceId: device.id,
              entityType: operation.entityType,
              entityId: operation.entityId,
              conflictType: conflictDraft.conflictType,
              status: conflictDraft.status,
              baseRevision: operation.baseRevision,
              localRevision: operation.baseRevision,
              remoteRevision: latestEntityRevision,
              localPayload: operation.payload ?? null,
              remotePayload: latestEntityOperation?.payload ?? null,
              resolutionStrategy: conflictDraft.resolutionStrategy,
              reason: conflictDraft.reason,
              revision,
            });

            return { row, conflict, duplicate: false };
          },
        );

        nextRevision = Math.max(
          nextRevision,
          Number(transactionResult.row.revision),
        );
        if (transactionResult.duplicate) {
          duplicateIdempotencyKeys.push(operation.idempotencyKey);
        }
        appliedOperations.push(toOperationDto(transactionResult.row));
        if (transactionResult.conflict) {
          conflicts.push(toConflictDto(transactionResult.conflict));
        }
      }

      return {
        revision: nextRevision,
        appliedOperations,
        conflicts,
        duplicateIdempotencyKeys,
        serverTimestamp: new Date().toISOString(),
      };
    },

    pull: async (
      userId: string,
      input: SyncPullInput,
    ): Promise<SyncPullResult> => {
      const device = assertDeviceOwnership(
        await repositories.devices.getById(input.deviceId),
        userId,
        input.deviceId,
      );
      const serverRevision = Number(
        await repositories.sync.getServerRevision(userId),
      );
      if (input.clientRevision > serverRevision) {
        throw new AppError(
          409,
          'SYNC_REVISION_MISMATCH',
          'Client revision is ahead of the server',
          { clientRevision: input.clientRevision, serverRevision },
        );
      }

      const changedEntities = (
        await repositories.sync.listOperationsSinceRevision(
          userId,
          input.clientRevision,
        )
      )
        .filter((row) => row.status === 'applied')
        .map(toOperationDto);
      const deletedEntities = changedEntities
        .filter((row) => row.operationType === 'delete')
        .map(
          ({
            id,
            entityType,
            entityId,
            revision,
            idempotencyKey,
            appliedAt,
          }) => ({
            id,
            entityType,
            entityId,
            revision,
            idempotencyKey,
            appliedAt,
          }),
        );
      const pullConflicts = (
        await repositories.sync.listConflictsSinceRevision(
          userId,
          input.clientRevision,
        )
      ).map(toConflictDto);

      return {
        revision: serverRevision,
        changedEntities,
        deletedEntities,
        conflicts: pullConflicts,
        metadata: {
          deviceId: device.id,
          clientRevision: input.clientRevision,
          lastSuccessfulSync: toIsoString(
            await repositories.sync.getLastSuccessfulSync(userId),
          ),
          pendingConflicts:
            await repositories.sync.countPendingConflicts(userId),
        },
        serverTimestamp: new Date().toISOString(),
      };
    },

    status: async (userId: string): Promise<SyncStatusResult> => ({
      serverRevision: Number(await repositories.sync.getServerRevision(userId)),
      pendingConflicts: await repositories.sync.countPendingConflicts(userId),
      lastSuccessfulSync: toIsoString(
        await repositories.sync.getLastSuccessfulSync(userId),
      ),
      serverTimestamp: new Date().toISOString(),
    }),
  };
};
