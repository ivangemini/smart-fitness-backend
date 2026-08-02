import { and, eq, isNotNull, isNull } from 'drizzle-orm';

import {
  socialMediaAppeals,
  type SocialMediaAppealReasonCode,
  type SocialMediaAppealRow,
} from '../schema/social-media-appeals.js';
import {
  socialMediaAssets,
  type SocialMediaAssetRow,
} from '../schema/social-media-assets.js';
import { BaseRepository } from './base.js';

export type CreateSocialMediaAppealRowInput = {
  assetId: string;
  ownerId: string;
  idempotencyKey: string;
  requestHash: string;
  reasonCode: SocialMediaAppealReasonCode;
  statement: string | null;
  submittedStateVersion: number;
  reopenedStateVersion: number;
  now: Date;
};

export class SocialMediaAppealRepository extends BaseRepository {
  async getOwnedAsset(
    ownerId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialMediaAssets)
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.userId, ownerId),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned Social media appeal asset');
  }

  async getByOwnerIdempotency(
    ownerId: string,
    idempotencyKey: string,
  ): Promise<SocialMediaAppealRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialMediaAppeals)
        .where(
          and(
            eq(socialMediaAppeals.ownerId, ownerId),
            eq(socialMediaAppeals.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load idempotent Social media appeal');
  }

  async getOwnedByAssetId(
    ownerId: string,
    assetId: string,
  ): Promise<SocialMediaAppealRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialMediaAppeals)
        .where(
          and(
            eq(socialMediaAppeals.assetId, assetId),
            eq(socialMediaAppeals.ownerId, ownerId),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned Social media appeal');
  }

  async reopenRejectedIfCurrent(
    ownerId: string,
    assetId: string,
    expectedStateVersion: number,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'review_required',
          stateVersion: expectedStateVersion + 1,
          stateReasonCode: 'moderation_review_required',
          manualReviewDecision: null,
          manualReviewedAt: null,
          appealPendingAt: now,
          retentionUntil: null,
          updatedAt: now,
          lastTransitionAt: now,
          reviewRequiredAt: now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.userId, ownerId),
            eq(socialMediaAssets.state, 'rejected'),
            eq(socialMediaAssets.stateVersion, expectedStateVersion),
            isNull(socialMediaAssets.publicDescriptor),
            isNull(socialMediaAssets.processingToken),
            isNotNull(socialMediaAssets.normalizedMasterObjectKey),
            isNull(socialMediaAssets.originCleanupAt),
            isNull(socialMediaAssets.appealPendingAt),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to reopen rejected Social media asset');
  }

  async create(
    input: CreateSocialMediaAppealRowInput,
  ): Promise<SocialMediaAppealRow> {
    return this.execute(async () => {
      const [row] = await this.db
        .insert(socialMediaAppeals)
        .values({
          assetId: input.assetId,
          ownerId: input.ownerId,
          idempotencyKey: input.idempotencyKey,
          requestHash: input.requestHash,
          reasonCode: input.reasonCode,
          statement: input.statement,
          submittedStateVersion: input.submittedStateVersion,
          reopenedStateVersion: input.reopenedStateVersion,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .returning();
      if (!row) throw new Error('Social media appeal insert returned no row');
      return row;
    }, 'Failed to create Social media appeal');
  }
}
