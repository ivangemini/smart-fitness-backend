import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';

import {
  ConflictRepositoryError,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import { conflicts, type ConflictRow } from '../schema/sync/conflicts.js';
import {
  syncOperations,
  type SyncOperationRow,
} from '../schema/sync/sync-operations.js';
import { BaseRepository } from './base.js';

export type CreateSyncOperationInput = {
  userId: string;
  deviceId: string | null;
  entityType: string;
  entityId: string;
  operationType: 'upsert' | 'delete';
  status: 'applied' | 'conflict';
  baseRevision: number;
  revision: number;
  payload?: Record<string, unknown> | null;
  error?: Record<string, unknown> | null;
  idempotencyKey: string;
  appliedAt?: Date | null;
};

export type CreateConflictInput = {
  userId: string;
  deviceId: string | null;
  entityType: string;
  entityId: string;
  conflictType: string;
  status: string;
  baseRevision: number;
  localRevision: number | null;
  remoteRevision: number | null;
  localPayload?: Record<string, unknown> | null;
  remotePayload?: Record<string, unknown> | null;
  resolvedPayload?: Record<string, unknown> | null;
  resolutionStrategy?: string | null;
  reason?: string | null;
  revision: number;
};

export type ResolveOwnedConflictInput = {
  userId: string;
  conflictId: string;
  expectedConflictRevision: number;
  expectedRemoteRevision: number;
  resolvedPayload: Record<string, unknown> | null;
  resolutionStrategy: 'keep_local' | 'keep_remote';
  resolutionIdempotencyKey: string;
  resolutionRequestHash: string;
  resolvedByDeviceId: string;
  revision: number;
  resolvedAt: Date;
};

export class SyncRepository extends BaseRepository {
  async lockUserRevision(userId: string): Promise<void> {
    await this.execute(async () => {
      await this.db.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`smart-fitness-sync:${userId}`}))`,
      );
    }, 'Failed to lock user sync revision');
  }

  async getServerRevision(userId: string): Promise<bigint> {
    return this.execute(async () => {
      const opMax = await this.db
        .select({
          revision: sql<bigint | null>`max(${syncOperations.revision})`,
        })
        .from(syncOperations)
        .where(eq(syncOperations.userId, userId));
      const conflictMax = await this.db
        .select({ revision: sql<bigint | null>`max(${conflicts.revision})` })
        .from(conflicts)
        .where(eq(conflicts.userId, userId));

      const maxRevision = [opMax[0]?.revision, conflictMax[0]?.revision]
        .filter(
          (value): value is bigint =>
            value !== null && value !== undefined,
        )
        .sort((a, b) => (a > b ? 1 : -1))
        .at(-1);
      return maxRevision ?? 0n;
    }, 'Failed to load server revision');
  }

  async getLatestRevisionValue(userId: string): Promise<number> {
    return Number(await this.getServerRevision(userId));
  }

  async getLatestOperation(userId: string): Promise<SyncOperationRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(syncOperations)
        .where(eq(syncOperations.userId, userId))
        .orderBy(
          desc(syncOperations.revision),
          desc(syncOperations.createdAt),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load latest sync operation');
  }

  async getLatestAppliedOperationForEntity(
    userId: string,
    entityType: string,
    entityId: string,
  ): Promise<SyncOperationRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(syncOperations)
        .where(
          and(
            eq(syncOperations.userId, userId),
            eq(syncOperations.entityType, entityType),
            eq(syncOperations.entityId, entityId),
            eq(syncOperations.status, 'applied'),
          ),
        )
        .orderBy(
          desc(syncOperations.revision),
          desc(syncOperations.createdAt),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load latest sync operation for entity');
  }

  async getLastSuccessfulSync(userId: string): Promise<Date | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          appliedAt: sql<Date | null>`max(${syncOperations.appliedAt})`,
        })
        .from(syncOperations)
        .where(
          and(
            eq(syncOperations.userId, userId),
            eq(syncOperations.status, 'applied'),
          ),
        );
      return row?.appliedAt ?? null;
    }, 'Failed to load last successful sync');
  }

  async countPendingConflicts(userId: string): Promise<number> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(conflicts)
        .where(
          and(
            eq(conflicts.userId, userId),
            eq(conflicts.status, 'pending'),
          ),
        );
      return row?.count ?? 0;
    }, 'Failed to count pending conflicts');
  }

  async findOperationByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<SyncOperationRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(syncOperations)
        .where(
          and(
            eq(syncOperations.userId, userId),
            eq(syncOperations.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load sync operation by idempotency key');
  }

  async listOperationsSinceRevision(
    userId: string,
    revision: number,
  ): Promise<SyncOperationRow[]> {
    return this.execute(
      async () =>
        this.db
          .select()
          .from(syncOperations)
          .where(
            and(
              eq(syncOperations.userId, userId),
              gt(syncOperations.revision, BigInt(revision)),
            ),
          )
          .orderBy(
            asc(syncOperations.revision),
            asc(syncOperations.createdAt),
          ),
      'Failed to list sync operations since revision',
    );
  }

  async listConflictsSinceRevision(
    userId: string,
    revision: number,
  ): Promise<ConflictRow[]> {
    return this.execute(
      async () =>
        this.db
          .select()
          .from(conflicts)
          .where(
            and(
              eq(conflicts.userId, userId),
              gt(conflicts.revision, BigInt(revision)),
            ),
          )
          .orderBy(asc(conflicts.revision), asc(conflicts.createdAt)),
      'Failed to list conflicts since revision',
    );
  }

  async createOperation(
    input: CreateSyncOperationInput,
  ): Promise<SyncOperationRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(syncOperations)
        .values({
          userId: input.userId,
          deviceId: input.deviceId,
          entityType: input.entityType,
          entityId: input.entityId,
          operationType: input.operationType,
          status: input.status,
          baseRevision: BigInt(input.baseRevision),
          revision: BigInt(input.revision),
          payload: input.payload ?? null,
          error: input.error ?? null,
          idempotencyKey: input.idempotencyKey,
          appliedAt: input.appliedAt ?? null,
          updatedAt: new Date(),
        })
        .onConflictDoNothing()
        .returning();

      if (row) {
        return row;
      }

      const existing = await this.findOperationByIdempotencyKey(
        input.userId,
        input.idempotencyKey,
      );
      if (!existing) {
        throw new ValidationRepositoryError(
          'Failed to create sync operation',
          { idempotencyKey: input.idempotencyKey },
        );
      }

      return existing;
    }, 'Failed to create sync operation');
  }

  async createConflict(input: CreateConflictInput): Promise<ConflictRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(conflicts)
        .values({
          userId: input.userId,
          deviceId: input.deviceId,
          entityType: input.entityType,
          entityId: input.entityId,
          conflictType: input.conflictType,
          status: input.status,
          baseRevision: BigInt(input.baseRevision),
          localRevision:
            input.localRevision === null
              ? null
              : BigInt(input.localRevision),
          remoteRevision:
            input.remoteRevision === null
              ? null
              : BigInt(input.remoteRevision),
          localPayload: input.localPayload ?? null,
          remotePayload: input.remotePayload ?? null,
          resolvedPayload: input.resolvedPayload ?? null,
          resolutionStrategy: input.resolutionStrategy ?? null,
          reason: input.reason ?? null,
          revision: BigInt(input.revision),
          updatedAt: new Date(),
          resolvedAt: null,
        })
        .onConflictDoNothing()
        .returning();

      if (row) {
        return row;
      }

      const existing = await this.getConflictByEntity(
        input.userId,
        input.entityType,
        input.entityId,
        input.baseRevision,
      );
      if (existing) {
        return existing;
      }

      throw new ConflictRepositoryError('Failed to create conflict', {
        userId: input.userId,
        entityType: input.entityType,
        entityId: input.entityId,
        baseRevision: input.baseRevision,
      });
    }, 'Failed to create conflict');
  }

  async getOwnedConflictById(
    userId: string,
    conflictId: string,
  ): Promise<ConflictRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(conflicts)
        .where(
          and(
            eq(conflicts.id, conflictId),
            eq(conflicts.userId, userId),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned sync conflict');
  }

  async getResolvedConflictByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<ConflictRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(conflicts)
        .where(
          and(
            eq(conflicts.userId, userId),
            eq(conflicts.resolutionIdempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load resolved sync conflict by idempotency key');
  }

  async resolveOwnedConflict(
    input: ResolveOwnedConflictInput,
  ): Promise<ConflictRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(conflicts)
        .set({
          status: 'resolved',
          resolvedPayload: input.resolvedPayload,
          resolutionStrategy: input.resolutionStrategy,
          resolutionIdempotencyKey: input.resolutionIdempotencyKey,
          resolutionRequestHash: input.resolutionRequestHash,
          resolvedByDeviceId: input.resolvedByDeviceId,
          reason:
            input.resolutionStrategy === 'keep_local'
              ? 'User selected the local version'
              : 'User selected the remote version',
          resolvedAt: input.resolvedAt,
          revision: BigInt(input.revision),
          updatedAt: input.resolvedAt,
        })
        .where(
          and(
            eq(conflicts.id, input.conflictId),
            eq(conflicts.userId, input.userId),
            eq(conflicts.status, 'pending'),
            eq(
              conflicts.revision,
              BigInt(input.expectedConflictRevision),
            ),
            eq(
              conflicts.remoteRevision,
              BigInt(input.expectedRemoteRevision),
            ),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to resolve owned sync conflict');
  }

  async getConflictByEntity(
    userId: string,
    entityType: string,
    entityId: string,
    baseRevision: number,
  ): Promise<ConflictRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(conflicts)
        .where(
          and(
            eq(conflicts.userId, userId),
            eq(conflicts.entityType, entityType),
            eq(conflicts.entityId, entityId),
            eq(conflicts.baseRevision, BigInt(baseRevision)),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load conflict');
  }
}
