import { and, asc, eq, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';

import {
  dataAccessExportArtifacts,
  dataAccessExportCleanupOperations,
  dataAccessExportDownloadGrants,
  type DataAccessExportArtifactRow,
  type DataAccessExportCleanupOperationRow,
} from '../schema/data-access-export-delivery.js';
import { BaseRepository } from './base.js';

export type ClaimedDataAccessExportCleanup = {
  operation: DataAccessExportCleanupOperationRow;
  artifact: DataAccessExportArtifactRow;
};

export type ReleaseDataAccessExportCleanupClaimInput = {
  operation: DataAccessExportCleanupOperationRow;
  claimToken: string;
  errorCode: string;
  now: Date;
};

export class DataAccessExportCleanupOperationRepository extends BaseRepository {
  async claimNextDue(
    claimToken: string,
    now: Date,
    leaseExpiresAt: Date,
  ): Promise<ClaimedDataAccessExportCleanup | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [candidate] = await db
            .select()
            .from(dataAccessExportCleanupOperations)
            .where(
              and(
                lte(dataAccessExportCleanupOperations.dueAt, now),
                isNull(dataAccessExportCleanupOperations.completedAt),
                sql`${dataAccessExportCleanupOperations.attemptCount} < 100`,
                or(
                  eq(dataAccessExportCleanupOperations.status, 'pending'),
                  and(
                    eq(dataAccessExportCleanupOperations.status, 'claimed'),
                    lte(
                      dataAccessExportCleanupOperations.claimLeaseExpiresAt,
                      now,
                    ),
                  ),
                ),
              ),
            )
            .orderBy(
              asc(dataAccessExportCleanupOperations.dueAt),
              asc(dataAccessExportCleanupOperations.id),
            )
            .limit(1)
            .for('update', { skipLocked: true });
          if (!candidate) return null;

          const [claimed] = await db
            .update(dataAccessExportCleanupOperations)
            .set({
              status: 'claimed',
              claimToken,
              claimLeaseExpiresAt: leaseExpiresAt,
              attemptCount: candidate.attemptCount + 1,
              lastErrorCode: null,
              updatedAt: now,
            })
            .where(eq(dataAccessExportCleanupOperations.id, candidate.id))
            .returning();
          if (!claimed) return null;

          const [artifact] = await db
            .select()
            .from(dataAccessExportArtifacts)
            .where(eq(dataAccessExportArtifacts.id, claimed.artifactId))
            .limit(1);
          if (!artifact) return null;
          return { operation: claimed, artifact };
        }),
      'Failed to claim due data-access export cleanup operation',
    );
  }

  async releaseClaim(
    input: ReleaseDataAccessExportCleanupClaimInput,
  ): Promise<boolean> {
    return this.execute(async () => {
      const [released] = await this.db
        .update(dataAccessExportCleanupOperations)
        .set({
          status: 'pending',
          claimToken: null,
          claimLeaseExpiresAt: null,
          lastErrorCode: input.errorCode,
          updatedAt: input.now,
        })
        .where(
          and(
            eq(dataAccessExportCleanupOperations.id, input.operation.id),
            eq(dataAccessExportCleanupOperations.status, 'claimed'),
            eq(dataAccessExportCleanupOperations.claimToken, input.claimToken),
          ),
        )
        .returning({ id: dataAccessExportCleanupOperations.id });
      return released !== undefined;
    }, 'Failed to release data-access export cleanup claim');
  }

  async completeClaimAfterStorageDeletion(
    operation: DataAccessExportCleanupOperationRow,
    claimToken: string,
    now: Date,
  ): Promise<boolean> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [claim] = await db
            .select()
            .from(dataAccessExportCleanupOperations)
            .where(
              and(
                eq(dataAccessExportCleanupOperations.id, operation.id),
                eq(dataAccessExportCleanupOperations.status, 'claimed'),
                eq(dataAccessExportCleanupOperations.claimToken, claimToken),
              ),
            )
            .limit(1)
            .for('update');
          if (!claim) return false;

          const [artifact] = await db
            .select()
            .from(dataAccessExportArtifacts)
            .where(eq(dataAccessExportArtifacts.id, claim.artifactId))
            .limit(1)
            .for('update');
          if (!artifact) return false;

          if (artifact.state !== 'deleted') {
            const [deleted] = await db
              .update(dataAccessExportArtifacts)
              .set({
                state: 'deleted',
                deletedAt: now,
                stateVersion: sql`${dataAccessExportArtifacts.stateVersion} + 1`,
                updatedAt: now,
              })
              .where(
                and(
                  eq(dataAccessExportArtifacts.id, artifact.id),
                  ne(dataAccessExportArtifacts.state, 'deleted'),
                ),
              )
              .returning({ id: dataAccessExportArtifacts.id });
            if (!deleted) return false;
          }

          await db
            .update(dataAccessExportDownloadGrants)
            .set({ revokedAt: now })
            .where(
              and(
                eq(dataAccessExportDownloadGrants.artifactId, artifact.id),
                isNull(dataAccessExportDownloadGrants.revokedAt),
              ),
            );

          const [completed] = await db
            .update(dataAccessExportCleanupOperations)
            .set({
              status: 'completed',
              claimToken: null,
              claimLeaseExpiresAt: null,
              lastErrorCode: null,
              completedAt: now,
              updatedAt: now,
            })
            .where(
              and(
                eq(dataAccessExportCleanupOperations.id, claim.id),
                eq(dataAccessExportCleanupOperations.status, 'claimed'),
                eq(dataAccessExportCleanupOperations.claimToken, claimToken),
              ),
            )
            .returning({ id: dataAccessExportCleanupOperations.id });
          return completed !== undefined;
        }),
      'Failed to complete data-access export cleanup claim',
    );
  }

  async hasIncompleteForOwner(userId: string): Promise<boolean> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ id: dataAccessExportCleanupOperations.id })
        .from(dataAccessExportCleanupOperations)
        .innerJoin(
          dataAccessExportArtifacts,
          eq(
            dataAccessExportArtifacts.id,
            dataAccessExportCleanupOperations.artifactId,
          ),
        )
        .where(
          and(
            eq(dataAccessExportArtifacts.userId, userId),
            ne(dataAccessExportCleanupOperations.status, 'completed'),
          ),
        )
        .limit(1);
      return row !== undefined;
    }, 'Failed to check owner data-access export cleanup state');
  }

  async makeOwnerCleanupDue(userId: string, now: Date): Promise<number> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const artifacts = await db
            .select({ id: dataAccessExportArtifacts.id })
            .from(dataAccessExportArtifacts)
            .where(
              and(
                eq(dataAccessExportArtifacts.userId, userId),
                ne(dataAccessExportArtifacts.state, 'deleted'),
              ),
            )
            .for('update');
          if (artifacts.length === 0) return 0;
          const artifactIds = artifacts.map((row) => row.id);
          const rows = await db
            .update(dataAccessExportCleanupOperations)
            .set({ dueAt: now, updatedAt: now })
            .where(
              and(
                inArray(
                  dataAccessExportCleanupOperations.artifactId,
                  artifactIds,
                ),
                eq(dataAccessExportCleanupOperations.status, 'pending'),
              ),
            )
            .returning({ id: dataAccessExportCleanupOperations.id });
          return rows.length;
        }),
      'Failed to schedule owner data-access export cleanup',
    );
  }
}
