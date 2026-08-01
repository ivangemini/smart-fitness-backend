import { and, asc, eq, lte } from 'drizzle-orm';

import type {
  SocialMediaAssetType,
  SocialMediaPublicDescriptor,
  SocialMediaState,
  SocialMediaStateReasonCode,
} from '../modules/social-media/contracts.js';
import {
  socialMediaAssets,
  type SocialMediaAssetRow,
} from '../schema/social-media-assets.js';
import { BaseRepository } from './base.js';

export type CreateSocialMediaAssetRowInput = {
  userId: string;
  assetType: SocialMediaAssetType;
  idempotencyKey: string;
  requestHash: string;
};

export type TransitionSocialMediaAssetRowInput = {
  assetId: string;
  userId: string;
  expectedState: SocialMediaState;
  expectedStateVersion: number;
  expectedProcessingToken: string | null;
  nextState: SocialMediaState;
  nextStateReasonCode: SocialMediaStateReasonCode | null;
  nextProcessingToken: string | null;
  nextProcessingLeaseExpiresAt: Date | null;
  nextPublicDescriptor: SocialMediaPublicDescriptor | null;
  nextRetentionUntil: Date | null;
  transitionAt: Date;
  timestampField:
    | 'quarantinedAt'
    | 'processingStartedAt'
    | 'reviewRequiredAt'
    | 'approvedAt'
    | 'rejectedAt'
    | 'failedAt'
    | 'deletedAt'
    | null;
};

export class SocialMediaAssetRepository extends BaseRepository {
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
    }, 'Failed to load owned social media asset');
  }

  async getOwnedByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialMediaAssets)
        .where(
          and(
            eq(socialMediaAssets.userId, userId),
            eq(socialMediaAssets.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load idempotent social media asset');
  }

  async createOwned(
    input: CreateSocialMediaAssetRowInput,
  ): Promise<SocialMediaAssetRow> {
    return this.execute(async () => {
      const now = new Date();
      const [created] = await this.db
        .insert(socialMediaAssets)
        .values({
          ...input,
          state: 'upload_pending',
          lifecycleVersion: 1,
          stateVersion: 1,
          createdAt: now,
          updatedAt: now,
          lastTransitionAt: now,
        })
        .onConflictDoNothing({
          target: [
            socialMediaAssets.userId,
            socialMediaAssets.idempotencyKey,
          ],
        })
        .returning();
      if (created) return created;

      const existing = await this.getOwnedByIdempotencyKey(
        input.userId,
        input.idempotencyKey,
      );
      if (!existing) {
        throw new Error('Media asset insert returned no owned row');
      }
      return existing;
    }, 'Failed to create social media asset');
  }

  async transitionOwned(
    input: TransitionSocialMediaAssetRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const conditions = [
        eq(socialMediaAssets.id, input.assetId),
        eq(socialMediaAssets.userId, input.userId),
        eq(socialMediaAssets.state, input.expectedState),
        eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
      ];
      if (input.expectedProcessingToken !== null) {
        conditions.push(
          eq(
            socialMediaAssets.processingToken,
            input.expectedProcessingToken,
          ),
        );
      }

      const timestampPatch = input.timestampField
        ? { [input.timestampField]: input.transitionAt }
        : {};
      const [updated] = await this.db
        .update(socialMediaAssets)
        .set({
          state: input.nextState,
          stateVersion: input.expectedStateVersion + 1,
          stateReasonCode: input.nextStateReasonCode,
          processingToken: input.nextProcessingToken,
          processingLeaseExpiresAt: input.nextProcessingLeaseExpiresAt,
          publicDescriptor: input.nextPublicDescriptor,
          retentionUntil: input.nextRetentionUntil,
          updatedAt: input.transitionAt,
          lastTransitionAt: input.transitionAt,
          ...timestampPatch,
        })
        .where(and(...conditions))
        .returning();
      return updated ?? null;
    }, 'Failed to transition owned social media asset');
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
              lte(socialMediaAssets.processingLeaseExpiresAt, now),
            ),
          )
          .orderBy(
            asc(socialMediaAssets.processingLeaseExpiresAt),
            asc(socialMediaAssets.id),
          )
          .limit(limit),
      'Failed to load stale social media workers',
    );
  }
}
