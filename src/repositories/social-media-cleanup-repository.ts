import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm';

import {
  socialMediaAssets,
  type SocialMediaAssetRow,
} from '../schema/social-media-assets.js';
import { BaseRepository } from './base.js';

const UNCONDITIONAL_ORIGIN_CLEANUP_STATES = [
  'approved',
  'failed',
  'deleted',
] as const;

const originCleanupEligibility = (now: Date) =>
  or(
    inArray(socialMediaAssets.state, [...UNCONDITIONAL_ORIGIN_CLEANUP_STATES]),
    and(
      eq(socialMediaAssets.state, 'rejected'),
      isNull(socialMediaAssets.appealPendingAt),
      lte(socialMediaAssets.retentionUntil, now),
    ),
  );

export class SocialMediaCleanupRepository extends BaseRepository {
  async getOwnedById(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialMediaAssets)
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.userId, userId),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load media cleanup asset');
  }

  async getById(assetId: string): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialMediaAssets)
        .where(eq(socialMediaAssets.id, assetId))
        .limit(1);
      return row ?? null;
    }, 'Failed to load media cleanup asset');
  }

  async expireRetentionState(
    assetId: string,
    expectedStateVersion: number,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'failed',
          stateVersion: expectedStateVersion + 1,
          stateReasonCode: sql`case
            when ${socialMediaAssets.state} = 'upload_pending'
              then 'upload_expired'
            else 'retention_expired'
          end`,
          processingToken: null,
          processingLeaseExpiresAt: null,
          publicDescriptor: null,
          retentionUntil: now,
          updatedAt: now,
          lastTransitionAt: now,
          failedAt: now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.stateVersion, expectedStateVersion),
            inArray(socialMediaAssets.state, [
              'upload_pending',
              'review_required',
            ]),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to expire retained media evidence');
  }

  async markAllOwnedDeletedForAccount(
    userId: string,
    now: Date,
  ): Promise<SocialMediaAssetRow[]> {
    return this.execute(async () => {
      await this.db
        .update(socialMediaAssets)
        .set({
          state: 'deleted',
          stateVersion: sql`${socialMediaAssets.stateVersion} + 1`,
          stateReasonCode: 'account_deleted',
          processingToken: null,
          processingLeaseExpiresAt: null,
          publicDescriptor: null,
          retentionUntil: now,
          updatedAt: now,
          lastTransitionAt: now,
          deletedAt: now,
        })
        .where(
          and(
            eq(socialMediaAssets.userId, userId),
            ne(socialMediaAssets.state, 'deleted'),
          ),
        );
      return this.db
        .select()
        .from(socialMediaAssets)
        .where(eq(socialMediaAssets.userId, userId))
        .orderBy(asc(socialMediaAssets.id));
    }, 'Failed to mark account media assets deleted');
  }

  async markOriginCleanup(
    userId: string,
    assetId: string,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          originCleanupAt: sql<Date>`greatest(${now}, ${socialMediaAssets.normalizedAt})`,
          updatedAt: sql<Date>`greatest(${socialMediaAssets.updatedAt}, ${now}, ${socialMediaAssets.normalizedAt})`,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.userId, userId),
            originCleanupEligibility(now),
            isNotNull(socialMediaAssets.normalizedAt),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to record private media origin cleanup');
  }

  async markOriginCleanupIfCurrent(
    assetId: string,
    expectedStateVersion: number,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          originCleanupAt: sql<Date>`greatest(${now}, ${socialMediaAssets.normalizedAt})`,
          updatedAt: sql<Date>`greatest(${socialMediaAssets.updatedAt}, ${now}, ${socialMediaAssets.normalizedAt})`,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.stateVersion, expectedStateVersion),
            originCleanupEligibility(now),
            isNotNull(socialMediaAssets.normalizedAt),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to record claimed private media origin cleanup');
  }

  async markDeliveryCleanup(
    userId: string,
    assetId: string,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          deliveryCleanupAt: sql<Date>`greatest(${now}, ${socialMediaAssets.deliveryStartedAt})`,
          updatedAt: sql<Date>`greatest(${socialMediaAssets.updatedAt}, ${now}, ${socialMediaAssets.deliveryStartedAt})`,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.userId, userId),
            eq(socialMediaAssets.state, 'deleted'),
            isNotNull(socialMediaAssets.deliveryStartedAt),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to record public media delivery cleanup');
  }

  async markDeliveryCleanupIfCurrent(
    assetId: string,
    expectedStateVersion: number,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          deliveryCleanupAt: sql<Date>`greatest(${now}, ${socialMediaAssets.deliveryStartedAt})`,
          updatedAt: sql<Date>`greatest(${socialMediaAssets.updatedAt}, ${now}, ${socialMediaAssets.deliveryStartedAt})`,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.stateVersion, expectedStateVersion),
            eq(socialMediaAssets.state, 'deleted'),
            isNotNull(socialMediaAssets.deliveryStartedAt),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to record claimed public media delivery cleanup');
  }

  async listTerminalCleanupCandidates(
    now: Date,
    limit: number,
  ): Promise<SocialMediaAssetRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(socialMediaAssets)
          .where(
            or(
              and(
                originCleanupEligibility(now),
                isNull(socialMediaAssets.originCleanupAt),
                isNotNull(socialMediaAssets.normalizedAt),
              ),
              and(
                eq(socialMediaAssets.state, 'deleted'),
                isNotNull(socialMediaAssets.deliveryStartedAt),
                isNull(socialMediaAssets.deliveryCleanupAt),
              ),
            ),
          )
          .orderBy(asc(socialMediaAssets.updatedAt), asc(socialMediaAssets.id))
          .limit(limit),
      'Failed to list terminal media cleanup candidates',
    );
  }
}
