import { and, asc, eq, isNull } from 'drizzle-orm';

import {
  socialMediaAssets,
  type SocialMediaAssetRow,
} from '../schema/social-media-assets.js';
import {
  socialMediaReviewActions,
  type SocialMediaReviewAction,
  type SocialMediaReviewReasonCode,
} from '../schema/social-media-review-actions.js';
import { BaseRepository } from './base.js';

export type CreateSocialMediaReviewActionInput = {
  assetId: string;
  operatorId: string;
  action: SocialMediaReviewAction;
  reasonCode: SocialMediaReviewReasonCode;
  fromStateVersion: number;
  toStateVersion: number;
  now: Date;
};

export class SocialMediaReviewRepository extends BaseRepository {
  async listReviewRequired(limit: number): Promise<SocialMediaAssetRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(socialMediaAssets)
          .where(
            and(
              eq(socialMediaAssets.state, 'review_required'),
              eq(socialMediaAssets.mediaModerationDecision, 'review_required'),
              isNull(socialMediaAssets.manualReviewDecision),
            ),
          )
          .orderBy(
            asc(socialMediaAssets.reviewRequiredAt),
            asc(socialMediaAssets.id),
          )
          .limit(limit),
      'Failed to list Social media review candidates',
    );
  }

  async getReviewRequired(
    assetId: string,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialMediaAssets)
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.state, 'review_required'),
            eq(socialMediaAssets.mediaModerationDecision, 'review_required'),
            isNull(socialMediaAssets.manualReviewDecision),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load Social media review candidate');
  }

  async approveIfCurrent(
    assetId: string,
    expectedStateVersion: number,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'quarantined',
          stateVersion: expectedStateVersion + 1,
          stateReasonCode: null,
          manualReviewDecision: 'allow',
          manualReviewedAt: now,
          updatedAt: now,
          lastTransitionAt: now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.state, 'review_required'),
            eq(socialMediaAssets.stateVersion, expectedStateVersion),
            eq(socialMediaAssets.mediaModerationDecision, 'review_required'),
            isNull(socialMediaAssets.manualReviewDecision),
            isNull(socialMediaAssets.publicDescriptor),
            isNull(socialMediaAssets.processingToken),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to approve Social media review candidate');
  }

  async rejectIfCurrent(
    assetId: string,
    expectedStateVersion: number,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'rejected',
          stateVersion: expectedStateVersion + 1,
          stateReasonCode: 'moderation_rejected',
          manualReviewDecision: 'reject',
          manualReviewedAt: now,
          retentionUntil: null,
          updatedAt: now,
          lastTransitionAt: now,
          rejectedAt: now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.state, 'review_required'),
            eq(socialMediaAssets.stateVersion, expectedStateVersion),
            eq(socialMediaAssets.mediaModerationDecision, 'review_required'),
            isNull(socialMediaAssets.manualReviewDecision),
            isNull(socialMediaAssets.publicDescriptor),
            isNull(socialMediaAssets.processingToken),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to reject Social media review candidate');
  }

  async createAction(input: CreateSocialMediaReviewActionInput): Promise<void> {
    await this.execute(
      () =>
        this.db.insert(socialMediaReviewActions).values({
          assetId: input.assetId,
          operatorId: input.operatorId,
          action: input.action,
          reasonCode: input.reasonCode,
          fromState: 'review_required',
          toState: input.action === 'approve' ? 'quarantined' : 'rejected',
          fromStateVersion: input.fromStateVersion,
          toStateVersion: input.toStateVersion,
          createdAt: input.now,
        }),
      'Failed to append Social media review action',
    );
  }
}
