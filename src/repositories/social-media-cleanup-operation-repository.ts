import {
  and,
  asc,
  eq,
  gt,
  isNull,
  lte,
  ne,
  notExists,
  or,
  sql,
} from 'drizzle-orm';

import { socialMediaAssets } from '../schema/social-media-assets.js';
import {
  socialMediaCleanupEvents,
  socialMediaCleanupOperations,
  socialMediaLegalHolds,
  type SocialMediaCleanupEventType,
  type SocialMediaCleanupOperationRow,
} from '../schema/social-media-cleanup-operations.js';
import { BaseRepository } from './base.js';

export type ReleaseCleanupClaimInput = {
  operation: SocialMediaCleanupOperationRow;
  claimToken: string;
  eventType: Extract<
    SocialMediaCleanupEventType,
    'failed' | 'blocked_by_legal_hold' | 'stale_state'
  >;
  errorCode: string;
  now: Date;
};

export class SocialMediaCleanupOperationRepository extends BaseRepository {
  async hasActiveLegalHold(assetId: string, now: Date): Promise<boolean> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ assetId: socialMediaLegalHolds.assetId })
        .from(socialMediaLegalHolds)
        .where(
          and(
            eq(socialMediaLegalHolds.assetId, assetId),
            gt(socialMediaLegalHolds.holdUntil, now),
          ),
        )
        .limit(1);
      return row !== undefined;
    }, 'Failed to check media legal hold');
  }

  async hasActiveLegalHoldForOwner(
    userId: string,
    now: Date,
  ): Promise<boolean> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ assetId: socialMediaLegalHolds.assetId })
        .from(socialMediaLegalHolds)
        .innerJoin(
          socialMediaAssets,
          eq(socialMediaAssets.id, socialMediaLegalHolds.assetId),
        )
        .where(
          and(
            eq(socialMediaAssets.userId, userId),
            gt(socialMediaLegalHolds.holdUntil, now),
          ),
        )
        .limit(1);
      return row !== undefined;
    }, 'Failed to check account media legal holds');
  }

  async claimNextDue(
    claimToken: string,
    now: Date,
    leaseExpiresAt: Date,
  ): Promise<SocialMediaCleanupOperationRow | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const activeHold = db
            .select({ assetId: socialMediaLegalHolds.assetId })
            .from(socialMediaLegalHolds)
            .where(
              and(
                eq(
                  socialMediaLegalHolds.assetId,
                  socialMediaCleanupOperations.assetId,
                ),
                gt(socialMediaLegalHolds.holdUntil, now),
              ),
            );
          const [candidate] = await db
            .select()
            .from(socialMediaCleanupOperations)
            .where(
              and(
                lte(socialMediaCleanupOperations.dueAt, now),
                isNull(socialMediaCleanupOperations.completedAt),
                sql`${socialMediaCleanupOperations.attemptCount} < 100`,
                or(
                  eq(socialMediaCleanupOperations.status, 'pending'),
                  and(
                    eq(socialMediaCleanupOperations.status, 'claimed'),
                    lte(
                      socialMediaCleanupOperations.claimLeaseExpiresAt,
                      now,
                    ),
                  ),
                ),
                notExists(activeHold),
              ),
            )
            .orderBy(
              asc(socialMediaCleanupOperations.dueAt),
              asc(socialMediaCleanupOperations.id),
            )
            .limit(1)
            .for('update', { skipLocked: true });
          if (!candidate) return null;

          const recovered = candidate.status === 'claimed';
          const [claimed] = await db
            .update(socialMediaCleanupOperations)
            .set({
              status: 'claimed',
              claimToken,
              claimLeaseExpiresAt: leaseExpiresAt,
              attemptCount: candidate.attemptCount + 1,
              lastErrorCode: null,
              updatedAt: now,
            })
            .where(eq(socialMediaCleanupOperations.id, candidate.id))
            .returning();
          if (!claimed) return null;
          await db.insert(socialMediaCleanupEvents).values({
            operationId: claimed.id,
            assetId: claimed.assetId,
            target: claimed.target,
            eventType: recovered ? 'recovered' : 'claimed',
            stateVersion: claimed.expectedStateVersion,
            attemptCount: claimed.attemptCount,
            createdAt: now,
          });
          return claimed;
        }),
      'Failed to claim due media cleanup operation',
    );
  }

  async completeClaim(
    operation: SocialMediaCleanupOperationRow,
    claimToken: string,
    now: Date,
  ): Promise<boolean> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [completed] = await db
            .update(socialMediaCleanupOperations)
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
                eq(socialMediaCleanupOperations.id, operation.id),
                eq(socialMediaCleanupOperations.status, 'claimed'),
                eq(socialMediaCleanupOperations.claimToken, claimToken),
                eq(
                  socialMediaCleanupOperations.expectedStateVersion,
                  operation.expectedStateVersion,
                ),
              ),
            )
            .returning();
          if (!completed) return false;
          await db.insert(socialMediaCleanupEvents).values({
            operationId: completed.id,
            assetId: completed.assetId,
            target: completed.target,
            eventType: 'completed',
            stateVersion: completed.expectedStateVersion,
            attemptCount: completed.attemptCount,
            createdAt: now,
          });
          return true;
        }),
      'Failed to complete media cleanup operation',
    );
  }

  async releaseClaim(input: ReleaseCleanupClaimInput): Promise<boolean> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [released] = await db
            .update(socialMediaCleanupOperations)
            .set({
              status: 'pending',
              claimToken: null,
              claimLeaseExpiresAt: null,
              lastErrorCode: input.errorCode,
              updatedAt: input.now,
            })
            .where(
              and(
                eq(socialMediaCleanupOperations.id, input.operation.id),
                eq(socialMediaCleanupOperations.status, 'claimed'),
                eq(
                  socialMediaCleanupOperations.claimToken,
                  input.claimToken,
                ),
              ),
            )
            .returning();
          if (!released) return false;
          await db.insert(socialMediaCleanupEvents).values({
            operationId: released.id,
            assetId: released.assetId,
            target: released.target,
            eventType: input.eventType,
            stateVersion: released.expectedStateVersion,
            attemptCount: released.attemptCount,
            errorCode: input.errorCode,
            createdAt: input.now,
          });
          return true;
        }),
      'Failed to release media cleanup claim',
    );
  }

  async hasIncompleteSiblingOperations(assetId: string): Promise<boolean> {
    return this.execute(async () => {
      const [row] = await this.db
        .select({ id: socialMediaCleanupOperations.id })
        .from(socialMediaCleanupOperations)
        .where(
          and(
            eq(socialMediaCleanupOperations.assetId, assetId),
            ne(socialMediaCleanupOperations.target, 'metadata_tombstone'),
            ne(socialMediaCleanupOperations.status, 'completed'),
          ),
        )
        .limit(1);
      return row !== undefined;
    }, 'Failed to check media cleanup dependencies');
  }

  async purgeTombstoneClaim(
    operation: SocialMediaCleanupOperationRow,
    claimToken: string,
    now: Date,
  ): Promise<boolean> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [claim] = await db
            .select()
            .from(socialMediaCleanupOperations)
            .where(
              and(
                eq(socialMediaCleanupOperations.id, operation.id),
                eq(socialMediaCleanupOperations.status, 'claimed'),
                eq(socialMediaCleanupOperations.claimToken, claimToken),
                eq(
                  socialMediaCleanupOperations.expectedStateVersion,
                  operation.expectedStateVersion,
                ),
              ),
            )
            .limit(1)
            .for('update');
          if (!claim) return false;
          const [sibling] = await db
            .select({ id: socialMediaCleanupOperations.id })
            .from(socialMediaCleanupOperations)
            .where(
              and(
                eq(socialMediaCleanupOperations.assetId, claim.assetId),
                ne(socialMediaCleanupOperations.target, 'metadata_tombstone'),
                ne(socialMediaCleanupOperations.status, 'completed'),
              ),
            )
            .limit(1);
          if (sibling) return false;
          const [asset] = await db
            .select({ id: socialMediaAssets.id })
            .from(socialMediaAssets)
            .where(
              and(
                eq(socialMediaAssets.id, claim.assetId),
                eq(socialMediaAssets.state, 'deleted'),
                eq(
                  socialMediaAssets.stateVersion,
                  claim.expectedStateVersion,
                ),
              ),
            )
            .limit(1)
            .for('update');
          if (!asset) return false;
          await db.insert(socialMediaCleanupEvents).values({
            operationId: claim.id,
            assetId: claim.assetId,
            target: claim.target,
            eventType: 'completed',
            stateVersion: claim.expectedStateVersion,
            attemptCount: claim.attemptCount,
            createdAt: now,
          });
          const [deleted] = await db
            .delete(socialMediaAssets)
            .where(eq(socialMediaAssets.id, claim.assetId))
            .returning({ id: socialMediaAssets.id });
          return deleted !== undefined;
        }),
      'Failed to purge media metadata tombstone',
    );
  }
}
