import { and, asc, eq, isNotNull, isNull, or } from 'drizzle-orm';

import { getSocialMediaRejectedRetentionUntil } from '../modules/social-media/retention.js';
import {
  socialMediaAppeals,
  type SocialMediaAppealRow,
} from '../schema/social-media-appeals.js';
import {
  socialMediaAssets,
  type SocialMediaAssetRow,
} from '../schema/social-media-assets.js';
import {
  socialMediaReviewActions,
  type SocialMediaReviewAction,
  type SocialMediaReviewReasonCode,
} from '../schema/social-media-review-actions.js';
import { socialMediaReviewEvidenceExports } from '../schema/social-media-review-evidence-exports.js';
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

export type CreateSocialMediaReviewEvidenceExportInput = {
  assetId: string;
  operatorId: string;
  stateVersion: number;
  sha256: string;
  contentLength: number;
  now: Date;
};

const reviewCandidate = () =>
  and(
    eq(socialMediaAssets.state, 'review_required'),
    isNull(socialMediaAssets.manualReviewDecision),
    or(
      eq(socialMediaAssets.mediaModerationDecision, 'review_required'),
      isNotNull(socialMediaAssets.appealPendingAt),
    ),
  );

export class SocialMediaReviewRepository extends BaseRepository {
  async listReviewRequired(limit: number): Promise<SocialMediaAssetRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(socialMediaAssets)
          .where(reviewCandidate())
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
        .where(and(eq(socialMediaAssets.id, assetId), reviewCandidate()))
        .limit(1);
      return row ?? null;
    }, 'Failed to load Social media review candidate');
  }

  async getReviewRequiredForUpdate(
    assetId: string,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialMediaAssets)
        .where(and(eq(socialMediaAssets.id, assetId), reviewCandidate()))
        .limit(1)
        .for('update');
      return row ?? null;
    }, 'Failed to lock Social media review candidate');
  }

  async getPendingAppeal(
    assetId: string,
  ): Promise<SocialMediaAppealRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(socialMediaAppeals)
        .where(
          and(
            eq(socialMediaAppeals.assetId, assetId),
            eq(socialMediaAppeals.status, 'pending'),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load pending Social media appeal');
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
          appealPendingAt: null,
          retentionUntil: null,
          updatedAt: now,
          lastTransitionAt: now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.state, 'review_required'),
            eq(socialMediaAssets.stateVersion, expectedStateVersion),
            isNull(socialMediaAssets.manualReviewDecision),
            or(
              eq(socialMediaAssets.mediaModerationDecision, 'review_required'),
              isNotNull(socialMediaAssets.appealPendingAt),
            ),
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
          appealPendingAt: null,
          retentionUntil: getSocialMediaRejectedRetentionUntil(now),
          updatedAt: now,
          lastTransitionAt: now,
          rejectedAt: now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, assetId),
            eq(socialMediaAssets.state, 'review_required'),
            eq(socialMediaAssets.stateVersion, expectedStateVersion),
            isNull(socialMediaAssets.manualReviewDecision),
            or(
              eq(socialMediaAssets.mediaModerationDecision, 'review_required'),
              isNotNull(socialMediaAssets.appealPendingAt),
            ),
            isNull(socialMediaAssets.publicDescriptor),
            isNull(socialMediaAssets.processingToken),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to reject Social media review candidate');
  }

  async resolvePendingAppeal(
    assetId: string,
    status: 'approved' | 'rejected',
    now: Date,
  ): Promise<SocialMediaAppealRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAppeals)
        .set({ status, updatedAt: now, resolvedAt: now })
        .where(
          and(
            eq(socialMediaAppeals.assetId, assetId),
            eq(socialMediaAppeals.status, 'pending'),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to resolve pending Social media appeal');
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

  async createEvidenceExport(
    input: CreateSocialMediaReviewEvidenceExportInput,
  ): Promise<void> {
    await this.execute(
      () =>
        this.db.insert(socialMediaReviewEvidenceExports).values({
          assetId: input.assetId,
          operatorId: input.operatorId,
          stateVersion: input.stateVersion,
          sha256: input.sha256,
          contentLength: input.contentLength,
          createdAt: input.now,
        }),
      'Failed to append Social media review evidence export',
    );
  }
}
