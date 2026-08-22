import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

import type { Database } from '../../db/client.js';
import type { RepositoryDb } from '../../db/repository.js';
import { AppError } from '../../lib/errors.js';
import type { SyncOperationInput } from '../../lib/sync.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import type { ConflictRow } from '../../schema/sync/conflicts.js';
import type { SyncOperationRow } from '../../schema/sync/sync-operations.js';
import {
  SYNC_CONFLICT_RESOLUTION_VERSION,
  syncConflictResolutionInputSchema,
  type SyncConflictResolutionChoice,
  type SyncConflictResolutionInput,
  type SyncConflictResolutionResult,
} from './sync-conflict-resolution-contract.js';
import {
  applyRoutedSyncEntityOperation,
  validateRoutedSyncEntityOperation,
} from './sync-operation-router.js';

export type SyncConflictResolutionAuditEvent = {
  db: RepositoryDb;
  userId: string;
  conflictId: string;
  entityType: string;
  entityId: string;
  choice: SyncConflictResolutionChoice;
  revision: number;
  duplicate: boolean;
};

export type SyncConflictResolutionServiceOptions = {
  onResolved?: (event: SyncConflictResolutionAuditEvent) => Promise<void>;
};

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

const resolutionRequestHash = (input: SyncConflictResolutionInput): string =>
  createHash('sha256')
    .update(
      JSON.stringify({
        schemaVersion: SYNC_CONFLICT_RESOLUTION_VERSION,
        deviceId: input.deviceId,
        conflictId: input.conflictId,
        expectedConflictRevision: input.expectedConflictRevision,
        expectedRemoteRevision: input.expectedRemoteRevision,
        choice: input.choice,
      }),
    )
    .digest('hex');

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

const auditResolved = async (
  options: SyncConflictResolutionServiceOptions,
  db: RepositoryDb,
  userId: string,
  conflict: ConflictRow,
  choice: SyncConflictResolutionChoice,
  duplicate: boolean,
): Promise<void> => {
  await options.onResolved?.({
    db,
    userId,
    conflictId: conflict.id,
    entityType: conflict.entityType,
    entityId: conflict.entityId,
    choice,
    revision: Number(conflict.revision),
    duplicate,
  });
};

const assertEquivalentResolutionReplay = (
  conflict: ConflictRow,
  operation: SyncOperationRow | null,
  input: SyncConflictResolutionInput,
  requestHash: string,
): SyncOperationRow => {
  const payload = conflict.resolvedPayload ?? null;
  if (
    conflict.id !== input.conflictId ||
    conflict.status !== 'resolved' ||
    conflict.resolutionStrategy !== input.choice ||
    conflict.resolutionIdempotencyKey !== input.idempotencyKey ||
    conflict.resolutionRequestHash !== requestHash ||
    conflict.resolvedByDeviceId !== input.deviceId ||
    conflict.remoteRevision === null ||
    Number(conflict.remoteRevision) !== input.expectedRemoteRevision ||
    operation === null ||
    operation.entityType !== conflict.entityType ||
    operation.entityId !== conflict.entityId ||
    operation.operationType !== inferOperationType(payload) ||
    operation.status !== 'applied' ||
    Number(operation.baseRevision) !== input.expectedRemoteRevision ||
    Number(operation.revision) !== Number(conflict.revision) ||
    !isDeepStrictEqual(operation.payload ?? null, payload)
  ) {
    throw new AppError(
      409,
      'SYNC_CONFLICT_IDEMPOTENCY_KEY_REUSE',
      'Conflict resolution idempotency key was reused for another request',
    );
  }
  return operation;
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
    latest.operationType !==
      inferOperationType(conflict.remotePayload ?? null) ||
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
  options: SyncConflictResolutionServiceOptions = {},
): SyncConflictResolutionService => {
  const repositories = createRepositoryLayer(db);

  return {
    resolve: async (
      userId: string,
      rawInput: unknown,
    ): Promise<SyncConflictResolutionResult> => {
      const input = syncConflictResolutionInputSchema.parse(rawInput);
      const requestHash = resolutionRequestHash(input);
      const device = await repositories.devices.getById(input.deviceId);
      if (!device) {
        throw new AppError(404, 'SYNC_DEVICE_NOT_FOUND', 'Device not found', {
          deviceId: input.deviceId,
        });
      }
      if (device.userId !== userId) {
        throw new AppError(
          403,
          'SYNC_OWNERSHIP_VIOLATION',
          'Device does not belong to the authenticated user',
        );
      }

      const existingConflict =
        await repositories.sync.getResolvedConflictByIdempotencyKey(
          userId,
          input.idempotencyKey,
        );
      const existingOperation =
        await repositories.sync.findOperationByIdempotencyKey(
          userId,
          input.idempotencyKey,
        );
      if (existingConflict || existingOperation) {
        if (!existingConflict) {
          throw new AppError(
            409,
            'SYNC_CONFLICT_IDEMPOTENCY_KEY_REUSE',
            'Conflict resolution idempotency key was already used',
          );
        }
        assertEquivalentResolutionReplay(
          existingConflict,
          existingOperation,
          input,
          requestHash,
        );
        await db.transaction(async (tx) =>
          auditResolved(
            options,
            tx,
            userId,
            existingConflict,
            input.choice,
            true,
          ),
        );
        return toResult(existingConflict, input.choice, true);
      }

      return repositories.runInTransaction(async (txRepositories) => {
        await txRepositories.sync.lockUserRevision(userId);

        const replayConflict =
          await txRepositories.sync.getResolvedConflictByIdempotencyKey(
            userId,
            input.idempotencyKey,
          );
        const replayOperation =
          await txRepositories.sync.findOperationByIdempotencyKey(
            userId,
            input.idempotencyKey,
          );
        if (replayConflict || replayOperation) {
          if (!replayConflict) {
            throw new AppError(
              409,
              'SYNC_CONFLICT_IDEMPOTENCY_KEY_REUSE',
              'Conflict resolution idempotency key was already used',
            );
          }
          assertEquivalentResolutionReplay(
            replayConflict,
            replayOperation,
            input,
            requestHash,
          );
          await auditResolved(
            options,
            txRepositories.db,
            userId,
            replayConflict,
            input.choice,
            true,
          );
          return toResult(replayConflict, input.choice, true);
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
          entityType: conflict.entityType,
          entityId: conflict.entityId,
          operationType: resolvedOperation.operationType,
          status: 'applied',
          baseRevision: input.expectedRemoteRevision,
          revision,
          payload: resolvedPayload,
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
          resolutionIdempotencyKey: input.idempotencyKey,
          resolutionRequestHash: requestHash,
          resolvedByDeviceId: device.id,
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

        await auditResolved(
          options,
          txRepositories.db,
          userId,
          resolved,
          input.choice,
          false,
        );
        return toResult(resolved, input.choice, false);
      });
    },
  };
};
