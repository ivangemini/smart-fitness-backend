import { and, asc, eq, isNull, lte, or } from 'drizzle-orm';

import type { SocialMediaPublicDescriptor } from '../modules/social-media/contracts.js';
import {
  socialMediaAssets,
  type SocialMediaAssetRow,
} from '../schema/social-media-assets.js';
import { BaseRepository } from './base.js';

export type ClaimMediaDeliveryRowInput = {
  assetId: string;
  userId: string;
  expectedStateVersion: number;
  processingToken: string;
  leaseExpiresAt: Date;
  now: Date;
};

export type CompleteMediaDeliveryRowInput = {
  assetId: string;
  userId: string;
  expectedStateVersion: number;
  processingToken: string;
  publicDescriptor: SocialMediaPublicDescriptor;
  now: Date;
};

export type ReleaseMediaDeliveryRowInput = {
  assetId: string;
  userId: string;
  expectedStateVersion: number;
  processingToken: string;
  now: Date;
};

export class SocialMediaDeliveryRepository extends BaseRepository {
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
    }, 'Failed to load owned media delivery asset');
  }

  async claimOwned(
    input: ClaimMediaDeliveryRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'processing',
          stateVersion: input.expectedStateVersion + 1,
          stateReasonCode: null,
          processingToken: input.processingToken,
          processingLeaseExpiresAt: input.leaseExpiresAt,
          updatedAt: input.now,
          lastTransitionAt: input.now,
          processingStartedAt: input.now,
          deliveryVersion: 1,
          deliveryStartedAt: input.now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, input.assetId),
            eq(socialMediaAssets.userId, input.userId),
            eq(socialMediaAssets.state, 'quarantined'),
            eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
            or(
              eq(socialMediaAssets.mediaModerationDecision, 'allow'),
              eq(socialMediaAssets.manualReviewDecision, 'allow'),
            ),
            isNull(socialMediaAssets.publicDescriptor),
            isNull(socialMediaAssets.deliveryGeneratedAt),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to claim media delivery asset');
  }

  async completeOwned(
    input: CompleteMediaDeliveryRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'approved',
          stateVersion: input.expectedStateVersion + 1,
          stateReasonCode: null,
          processingToken: null,
          processingLeaseExpiresAt: null,
          publicDescriptor: input.publicDescriptor,
          deliveryVersion: 1,
          deliveryGeneratedAt: input.now,
          updatedAt: input.now,
          lastTransitionAt: input.now,
          approvedAt: input.now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, input.assetId),
            eq(socialMediaAssets.userId, input.userId),
            eq(socialMediaAssets.state, 'processing'),
            eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
            eq(socialMediaAssets.processingToken, input.processingToken),
            or(
              eq(socialMediaAssets.mediaModerationDecision, 'allow'),
              eq(socialMediaAssets.manualReviewDecision, 'allow'),
            ),
            isNull(socialMediaAssets.publicDescriptor),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to complete media delivery asset');
  }

  async releaseOwned(
    input: ReleaseMediaDeliveryRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'quarantined',
          stateVersion: input.expectedStateVersion + 1,
          stateReasonCode: 'delivery_generation_failed',
          processingToken: null,
          processingLeaseExpiresAt: null,
          updatedAt: input.now,
          lastTransitionAt: input.now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, input.assetId),
            eq(socialMediaAssets.userId, input.userId),
            eq(socialMediaAssets.state, 'processing'),
            eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
            eq(socialMediaAssets.processingToken, input.processingToken),
            or(
              eq(socialMediaAssets.mediaModerationDecision, 'allow'),
              eq(socialMediaAssets.manualReviewDecision, 'allow'),
            ),
            isNull(socialMediaAssets.publicDescriptor),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to release media delivery asset');
  }

  async listReady(limit: number): Promise<SocialMediaAssetRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(socialMediaAssets)
          .where(
            and(
              eq(socialMediaAssets.state, 'quarantined'),
              or(
                eq(socialMediaAssets.mediaModerationDecision, 'allow'),
                eq(socialMediaAssets.manualReviewDecision, 'allow'),
              ),
              isNull(socialMediaAssets.publicDescriptor),
              isNull(socialMediaAssets.deliveryGeneratedAt),
            ),
          )
          .orderBy(
            asc(socialMediaAssets.moderatedAt),
            asc(socialMediaAssets.id),
          )
          .limit(limit),
      'Failed to list media delivery candidates',
    );
  }

  async listExpiredProcessing(
    now: Date,
    limit: number,
  ): Promise<SocialMediaAssetRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(socialMediaAssets)
          .where(
            and(
              eq(socialMediaAssets.state, 'processing'),
              or(
                eq(socialMediaAssets.mediaModerationDecision, 'allow'),
                eq(socialMediaAssets.manualReviewDecision, 'allow'),
              ),
              isNull(socialMediaAssets.publicDescriptor),
              lte(socialMediaAssets.processingLeaseExpiresAt, now),
            ),
          )
          .orderBy(
            asc(socialMediaAssets.processingLeaseExpiresAt),
            asc(socialMediaAssets.id),
          )
          .limit(limit),
      'Failed to list stale media delivery workers',
    );
  }

  async recoverExpired(
    row: SocialMediaAssetRow,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    const processingToken = row.processingToken;
    if (!processingToken) return null;
    return this.execute(async () => {
      const [updated] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'quarantined',
          stateVersion: row.stateVersion + 1,
          stateReasonCode: 'worker_lease_expired',
          processingToken: null,
          processingLeaseExpiresAt: null,
          updatedAt: now,
          lastTransitionAt: now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, row.id),
            eq(socialMediaAssets.userId, row.userId),
            eq(socialMediaAssets.state, 'processing'),
            eq(socialMediaAssets.stateVersion, row.stateVersion),
            eq(socialMediaAssets.processingToken, processingToken),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to recover expired media delivery worker');
  }
}
