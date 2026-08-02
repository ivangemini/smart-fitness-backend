import { and, asc, eq, isNull, lte } from 'drizzle-orm';

import type {
  ModerationDecision,
  ModerationReasonCode,
} from '../modules/content-moderation/contracts.js';
import type {
  MediaClassifierOutput,
  MediaModerationDecision,
  MediaModerationFailureCode,
  MediaModerationReasonCode,
} from '../modules/media-moderation/contracts.js';
import type { NormalizedSocialMediaMaster } from '../modules/social-media/normalization-contracts.js';
import { getSocialMediaRejectedRetentionUntil } from '../modules/social-media/retention.js';
import {
  socialMediaAssets,
  type SocialMediaAssetRow,
} from '../schema/social-media-assets.js';
import { BaseRepository } from './base.js';

export type ClaimMediaModerationRowInput = {
  assetId: string;
  userId: string;
  expectedStateVersion: number;
  processingToken: string;
  leaseExpiresAt: Date;
  now: Date;
};

export type CompleteMediaModerationRowInput = {
  assetId: string;
  userId: string;
  expectedStateVersion: number;
  processingToken: string;
  master: NormalizedSocialMediaMaster;
  classifier: MediaClassifierOutput;
  classifierProviderIdentifier: string | null;
  classifierModelIdentifier: string | null;
  ocrProviderIdentifier: string | null;
  ocrModelIdentifier: string | null;
  ocrTextHash: string | null;
  ocrTextLength: number | null;
  ocrModerationDecision: ModerationDecision | null;
  ocrModerationReasonCodes: ModerationReasonCode[];
  decision: MediaModerationDecision;
  reasonCodes: MediaModerationReasonCode[];
  failureCode: MediaModerationFailureCode | null;
  attempts: number;
  latencyMs: number;
  now: Date;
};

export type FailMediaModerationRowInput = {
  assetId: string;
  userId: string;
  expectedStateVersion: number;
  processingToken: string;
  now: Date;
};

const completionState = (
  decision: MediaModerationDecision,
): 'quarantined' | 'review_required' | 'rejected' =>
  decision === 'allow'
    ? 'quarantined'
    : decision === 'review_required'
      ? 'review_required'
      : 'rejected';

export class SocialMediaModerationRepository extends BaseRepository {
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
    }, 'Failed to load owned media moderation asset');
  }

  async claimOwned(
    input: ClaimMediaModerationRowInput,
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
        })
        .where(
          and(
            eq(socialMediaAssets.id, input.assetId),
            eq(socialMediaAssets.userId, input.userId),
            eq(socialMediaAssets.state, 'quarantined'),
            eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
            isNull(socialMediaAssets.mediaModerationDecision),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to claim media moderation asset');
  }

  async completeOwned(
    input: CompleteMediaModerationRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const nextState = completionState(input.decision);
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          state: nextState,
          stateVersion: input.expectedStateVersion + 1,
          stateReasonCode:
            input.decision === 'review_required'
              ? 'moderation_review_required'
              : input.decision === 'reject'
                ? 'moderation_rejected'
                : null,
          normalizationVersion: input.master.normalizationVersion,
          normalizedMasterObjectKey: input.master.objectKey,
          normalizedMediaType: input.master.mediaType,
          normalizedByteSize: input.master.byteSize,
          normalizedWidth: input.master.width,
          normalizedHeight: input.master.height,
          normalizedPixelCount: input.master.pixelCount,
          normalizedSha256: input.master.sha256,
          mediaModerationSchemaVersion: input.classifier.schemaVersion,
          mediaModerationPolicyVersion: input.classifier.policyVersion,
          mediaClassifierParserVersion: input.classifier.parserVersion,
          mediaOcrParserVersion: 1,
          mediaClassifierProviderIdentifier: input.classifierProviderIdentifier,
          mediaClassifierModelIdentifier: input.classifierModelIdentifier,
          mediaOcrProviderIdentifier: input.ocrProviderIdentifier,
          mediaOcrModelIdentifier: input.ocrModelIdentifier,
          mediaClassifierSignals: input.classifier.categories,
          mediaFitnessContexts: input.classifier.fitnessContexts,
          mediaRiskContexts: input.classifier.riskContexts,
          ocrTextHash: input.ocrTextHash,
          ocrTextLength: input.ocrTextLength,
          ocrModerationDecision: input.ocrModerationDecision,
          ocrModerationReasonCodes: input.ocrModerationReasonCodes,
          mediaModerationDecision: input.decision,
          mediaModerationReasonCodes: input.reasonCodes,
          mediaModerationFailureCode: input.failureCode,
          mediaModerationAttempts: input.attempts,
          mediaModerationLatencyMs: input.latencyMs,
          processingToken: null,
          processingLeaseExpiresAt: null,
          updatedAt: input.now,
          lastTransitionAt: input.now,
          normalizedAt: input.now,
          moderatedAt: input.now,
          ...(input.decision === 'review_required'
            ? { reviewRequiredAt: input.now }
            : {}),
          ...(input.decision === 'reject'
            ? {
                rejectedAt: input.now,
                retentionUntil: getSocialMediaRejectedRetentionUntil(input.now),
              }
            : {}),
        })
        .where(
          and(
            eq(socialMediaAssets.id, input.assetId),
            eq(socialMediaAssets.userId, input.userId),
            eq(socialMediaAssets.state, 'processing'),
            eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
            eq(socialMediaAssets.processingToken, input.processingToken),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to complete media moderation asset');
  }

  async failOwned(
    input: FailMediaModerationRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'failed',
          stateVersion: input.expectedStateVersion + 1,
          stateReasonCode: 'processing_failed',
          processingToken: null,
          processingLeaseExpiresAt: null,
          retentionUntil: input.now,
          updatedAt: input.now,
          lastTransitionAt: input.now,
          failedAt: input.now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, input.assetId),
            eq(socialMediaAssets.userId, input.userId),
            eq(socialMediaAssets.state, 'processing'),
            eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
            eq(socialMediaAssets.processingToken, input.processingToken),
          ),
        )
        .returning();
      return row ?? null;
    }, 'Failed to mark media moderation processing failed');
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
              isNull(socialMediaAssets.mediaModerationDecision),
            ),
          )
          .orderBy(
            asc(socialMediaAssets.quarantinedAt),
            asc(socialMediaAssets.id),
          )
          .limit(limit),
      'Failed to list media moderation candidates',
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
              lte(socialMediaAssets.processingLeaseExpiresAt, now),
            ),
          )
          .orderBy(
            asc(socialMediaAssets.processingLeaseExpiresAt),
            asc(socialMediaAssets.id),
          )
          .limit(limit),
      'Failed to list stale media moderation workers',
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
    }, 'Failed to recover expired media moderation worker');
  }
}
