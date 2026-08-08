import { and, eq, gt, gte, isNull, or, sql } from 'drizzle-orm';

import { InternalRepositoryError } from '../lib/repository-errors.js';
import type {
  DataAccessExportArtifactFailureCode,
  DataAccessExportArtifactLifecycle,
  DataAccessExportDownloadGrantPersistence,
} from '../privacy/data-access-export-delivery-contract.js';
import {
  dataAccessExportArtifacts,
  dataAccessExportCleanupOperations,
  dataAccessExportDownloadGrants,
  type DataAccessExportArtifactRow,
  type DataAccessExportDownloadGrantRow,
} from '../schema/data-access-export-delivery.js';
import { dataAccessExportRequests } from '../schema/data-access-export-requests.js';
import { BaseRepository } from './base.js';

export type DataAccessExportArtifactPersistResult =
  | { status: 'created'; row: DataAccessExportArtifactRow }
  | { status: 'replay'; row: DataAccessExportArtifactRow };

const asDate = (value: string): Date => new Date(value);

export class DataAccessExportDeliveryRepository extends BaseRepository {
  async getOwnedArtifact(
    userId: string,
    artifactReference: string,
  ): Promise<DataAccessExportArtifactRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(dataAccessExportArtifacts)
        .where(
          and(
            eq(dataAccessExportArtifacts.userId, userId),
            eq(dataAccessExportArtifacts.artifactReference, artifactReference),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned data-access export artifact');
  }

  async getOwnedArtifactByRequestReference(
    userId: string,
    requestReference: string,
  ): Promise<DataAccessExportArtifactRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ artifact: dataAccessExportArtifacts })
        .from(dataAccessExportArtifacts)
        .innerJoin(
          dataAccessExportRequests,
          eq(dataAccessExportRequests.id, dataAccessExportArtifacts.requestId),
        )
        .where(
          and(
            eq(dataAccessExportArtifacts.userId, userId),
            eq(dataAccessExportRequests.userId, userId),
            eq(dataAccessExportRequests.requestReference, requestReference),
          ),
        )
        .limit(1);
      return row?.artifact ?? null;
    }, 'Failed to load owned data-access export artifact by request');
  }

  async createOrReplayArtifact(
    lifecycle: DataAccessExportArtifactLifecycle,
  ): Promise<DataAccessExportArtifactPersistResult> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [request] = await db
            .select()
            .from(dataAccessExportRequests)
            .where(
              and(
                eq(dataAccessExportRequests.userId, lifecycle.userId),
                eq(
                  dataAccessExportRequests.requestReference,
                  lifecycle.requestReference,
                ),
              ),
            )
            .limit(1)
            .for('update');
          if (!request) {
            throw new InternalRepositoryError(
              'Data-access export artifact has no owned audit request',
            );
          }

          const [existing] = await db
            .select()
            .from(dataAccessExportArtifacts)
            .where(eq(dataAccessExportArtifacts.requestId, request.id))
            .limit(1);
          if (existing) return { status: 'replay', row: existing };

          const createdAt = asDate(lifecycle.createdAt);
          const expiresAt = asDate(lifecycle.expiresAt);
          const [created] = await db
            .insert(dataAccessExportArtifacts)
            .values({
              artifactReference: lifecycle.artifactReference,
              userId: lifecycle.userId,
              requestId: request.id,
              deliverySchemaVersion: lifecycle.deliverySchemaVersion,
              objectKey: lifecycle.objectKey,
              filename: lifecycle.filename,
              mediaType: lifecycle.mediaType,
              byteLength: lifecycle.byteLength,
              sha256: lifecycle.sha256,
              state: lifecycle.state,
              failureCode: lifecycle.failureCode,
              createdAt,
              expiresAt,
              availableAt: lifecycle.availableAt
                ? asDate(lifecycle.availableAt)
                : null,
              revokedAt: lifecycle.revokedAt
                ? asDate(lifecycle.revokedAt)
                : null,
              failedAt: lifecycle.failedAt ? asDate(lifecycle.failedAt) : null,
              deletedAt: lifecycle.deletedAt
                ? asDate(lifecycle.deletedAt)
                : null,
              updatedAt: createdAt,
            })
            .returning();
          if (!created) {
            throw new InternalRepositoryError(
              'Data-access export artifact insert returned no row',
            );
          }

          await db.insert(dataAccessExportCleanupOperations).values({
            artifactId: created.id,
            dueAt: created.expiresAt,
            createdAt,
            updatedAt: createdAt,
          });
          return { status: 'created', row: created };
        }),
      'Failed to persist data-access export artifact',
    );
  }

  async markArtifactAvailable(
    userId: string,
    artifactReference: string,
    expectedStateVersion: number,
    at: Date,
  ): Promise<DataAccessExportArtifactRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(dataAccessExportArtifacts)
        .set({
          state: 'available',
          availableAt: at,
          stateVersion: sql`${dataAccessExportArtifacts.stateVersion} + 1`,
          updatedAt: at,
        })
        .where(
          and(
            eq(dataAccessExportArtifacts.userId, userId),
            eq(dataAccessExportArtifacts.artifactReference, artifactReference),
            eq(dataAccessExportArtifacts.state, 'pending_storage'),
            eq(dataAccessExportArtifacts.stateVersion, expectedStateVersion),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to mark data-access export artifact available');
  }

  async failPendingArtifact(
    userId: string,
    artifactReference: string,
    expectedStateVersion: number,
    failureCode: DataAccessExportArtifactFailureCode,
    at: Date,
  ): Promise<DataAccessExportArtifactRow | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [row] = await db
            .update(dataAccessExportArtifacts)
            .set({
              state: 'failed',
              failureCode,
              failedAt: at,
              stateVersion: sql`${dataAccessExportArtifacts.stateVersion} + 1`,
              updatedAt: at,
            })
            .where(
              and(
                eq(dataAccessExportArtifacts.userId, userId),
                eq(
                  dataAccessExportArtifacts.artifactReference,
                  artifactReference,
                ),
                eq(dataAccessExportArtifacts.state, 'pending_storage'),
                eq(
                  dataAccessExportArtifacts.stateVersion,
                  expectedStateVersion,
                ),
              ),
            )
            .returning();
          if (!row) return null;
          await db
            .update(dataAccessExportCleanupOperations)
            .set({ dueAt: at, updatedAt: at })
            .where(
              and(
                eq(dataAccessExportCleanupOperations.artifactId, row.id),
                eq(dataAccessExportCleanupOperations.status, 'pending'),
              ),
            );
          return row;
        }),
      'Failed to mark data-access export artifact failed',
    );
  }

  async revokeArtifact(
    userId: string,
    artifactReference: string,
    expectedStateVersion: number,
    at: Date,
  ): Promise<DataAccessExportArtifactRow | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [row] = await db
            .update(dataAccessExportArtifacts)
            .set({
              state: 'revoked',
              revokedAt: at,
              stateVersion: sql`${dataAccessExportArtifacts.stateVersion} + 1`,
              updatedAt: at,
            })
            .where(
              and(
                eq(dataAccessExportArtifacts.userId, userId),
                eq(
                  dataAccessExportArtifacts.artifactReference,
                  artifactReference,
                ),
                or(
                  eq(dataAccessExportArtifacts.state, 'pending_storage'),
                  eq(dataAccessExportArtifacts.state, 'available'),
                ),
                eq(
                  dataAccessExportArtifacts.stateVersion,
                  expectedStateVersion,
                ),
              ),
            )
            .returning();
          if (!row) return null;
          await db
            .update(dataAccessExportDownloadGrants)
            .set({ revokedAt: at })
            .where(
              and(
                eq(dataAccessExportDownloadGrants.artifactId, row.id),
                isNull(dataAccessExportDownloadGrants.revokedAt),
              ),
            );
          await db
            .update(dataAccessExportCleanupOperations)
            .set({ dueAt: at, updatedAt: at })
            .where(
              and(
                eq(dataAccessExportCleanupOperations.artifactId, row.id),
                eq(dataAccessExportCleanupOperations.status, 'pending'),
              ),
            );
          return row;
        }),
      'Failed to revoke data-access export artifact',
    );
  }

  async persistDownloadGrant(
    grant: DataAccessExportDownloadGrantPersistence,
  ): Promise<DataAccessExportDownloadGrantRow | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const issuedAt = asDate(grant.issuedAt);
          const expiresAt = asDate(grant.expiresAt);
          const [artifact] = await db
            .select()
            .from(dataAccessExportArtifacts)
            .where(
              and(
                eq(dataAccessExportArtifacts.userId, grant.userId),
                eq(
                  dataAccessExportArtifacts.artifactReference,
                  grant.artifactReference,
                ),
                eq(dataAccessExportArtifacts.state, 'available'),
                gt(dataAccessExportArtifacts.expiresAt, issuedAt),
                gte(dataAccessExportArtifacts.expiresAt, expiresAt),
              ),
            )
            .limit(1)
            .for('update');
          if (!artifact) return null;

          const [created] = await db
            .insert(dataAccessExportDownloadGrants)
            .values({
              artifactId: artifact.id,
              userId: grant.userId,
              deliverySchemaVersion: grant.deliverySchemaVersion,
              tokenHash: grant.tokenHash,
              issuedAt,
              expiresAt,
              revokedAt: grant.revokedAt ? asDate(grant.revokedAt) : null,
              createdAt: issuedAt,
            })
            .onConflictDoNothing({
              target: dataAccessExportDownloadGrants.tokenHash,
            })
            .returning();
          if (created) return created;

          const [existing] = await db
            .select()
            .from(dataAccessExportDownloadGrants)
            .where(
              and(
                eq(dataAccessExportDownloadGrants.artifactId, artifact.id),
                eq(dataAccessExportDownloadGrants.userId, grant.userId),
                eq(dataAccessExportDownloadGrants.tokenHash, grant.tokenHash),
              ),
            )
            .limit(1);
          return existing ?? null;
        }),
      'Failed to persist data-access export download grant',
    );
  }

  async getOwnedDownloadGrantByTokenHash(
    userId: string,
    artifactReference: string,
    tokenHash: string,
  ): Promise<DataAccessExportDownloadGrantRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ grant: dataAccessExportDownloadGrants })
        .from(dataAccessExportDownloadGrants)
        .innerJoin(
          dataAccessExportArtifacts,
          eq(
            dataAccessExportArtifacts.id,
            dataAccessExportDownloadGrants.artifactId,
          ),
        )
        .where(
          and(
            eq(dataAccessExportArtifacts.userId, userId),
            eq(dataAccessExportArtifacts.artifactReference, artifactReference),
            eq(dataAccessExportDownloadGrants.userId, userId),
            eq(dataAccessExportDownloadGrants.tokenHash, tokenHash),
          ),
        )
        .limit(1);
      return row?.grant ?? null;
    }, 'Failed to load owned data-access export download grant');
  }

  async revokeOwnedDownloadGrants(
    userId: string,
    artifactReference: string,
    at: Date,
  ): Promise<number> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [artifact] = await db
            .select({ id: dataAccessExportArtifacts.id })
            .from(dataAccessExportArtifacts)
            .where(
              and(
                eq(dataAccessExportArtifacts.userId, userId),
                eq(
                  dataAccessExportArtifacts.artifactReference,
                  artifactReference,
                ),
              ),
            )
            .limit(1)
            .for('update');
          if (!artifact) return 0;
          const rows = await db
            .update(dataAccessExportDownloadGrants)
            .set({ revokedAt: at })
            .where(
              and(
                eq(dataAccessExportDownloadGrants.artifactId, artifact.id),
                eq(dataAccessExportDownloadGrants.userId, userId),
                isNull(dataAccessExportDownloadGrants.revokedAt),
              ),
            )
            .returning({ id: dataAccessExportDownloadGrants.id });
          return rows.length;
        }),
      'Failed to revoke data-access export download grants',
    );
  }
}
