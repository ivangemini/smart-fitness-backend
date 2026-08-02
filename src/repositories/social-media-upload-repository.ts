import { and, asc, eq, lte } from 'drizzle-orm';

import type {
  SocialMediaAssetType,
  SocialMediaState,
  SocialMediaStateReasonCode,
} from '../modules/social-media/contracts.js';
import type {
  SocialMediaUploadType,
  ValidatedSocialMediaSource,
} from '../modules/social-media/upload-contracts.js';
import {
  socialMediaAssets,
  type SocialMediaAssetRow,
} from '../schema/social-media-assets.js';
import { socialProfiles } from '../schema/social-profiles.js';
import { BaseRepository } from './base.js';

export type CreatePendingMediaUploadRowInput = {
  assetId: string;
  userId: string;
  assetType: SocialMediaAssetType;
  idempotencyKey: string;
  requestHash: string;
  quarantineObjectKey: string;
  uploadExpiresAt: Date;
  declaredMediaType: SocialMediaUploadType;
  declaredByteSize: number;
  now: Date;
};

export type MarkValidatedQuarantineRowInput = {
  assetId: string;
  userId: string;
  expectedStateVersion: number;
  source: ValidatedSocialMediaSource;
  now: Date;
};

export type MarkUploadFailedRowInput = {
  assetId: string;
  userId: string;
  expectedStateVersion: number;
  reasonCode: Extract<
    SocialMediaStateReasonCode,
    'upload_expired' | 'validation_failed'
  >;
  now: Date;
};

export type DeleteUploadedAssetRowInput = {
  assetId: string;
  userId: string;
  expectedState: SocialMediaState;
  expectedStateVersion: number;
  expectedProcessingToken: string | null;
  now: Date;
};

export class SocialMediaUploadRepository extends BaseRepository {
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
    }, 'Failed to load owned private media upload');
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
    }, 'Failed to load idempotent private media upload');
  }

  async createPendingUpload(
    input: CreatePendingMediaUploadRowInput,
  ): Promise<SocialMediaAssetRow> {
    return this.execute(async () => {
      const [created] = await this.db
        .insert(socialMediaAssets)
        .values({
          id: input.assetId,
          userId: input.userId,
          assetType: input.assetType,
          state: 'upload_pending',
          lifecycleVersion: 1,
          stateVersion: 1,
          idempotencyKey: input.idempotencyKey,
          requestHash: input.requestHash,
          quarantineObjectKey: input.quarantineObjectKey,
          uploadExpiresAt: input.uploadExpiresAt,
          declaredMediaType: input.declaredMediaType,
          declaredByteSize: input.declaredByteSize,
          uploadAttemptCount: 1,
          createdAt: input.now,
          updatedAt: input.now,
          lastTransitionAt: input.now,
        })
        .onConflictDoNothing({
          target: [socialMediaAssets.userId, socialMediaAssets.idempotencyKey],
        })
        .returning();
      if (created) return created;

      const existing = await this.getOwnedByIdempotencyKey(
        input.userId,
        input.idempotencyKey,
      );
      if (!existing) {
        throw new Error('Private media upload insert returned no owned row');
      }
      return existing;
    }, 'Failed to create private media upload');
  }

  async markValidatedQuarantine(
    input: MarkValidatedQuarantineRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'quarantined',
          stateVersion: input.expectedStateVersion + 1,
          stateReasonCode: null,
          validationVersion: input.source.validationVersion,
          validatedMediaType: input.source.mediaType,
          validatedByteSize: input.source.byteSize,
          sourceWidth: input.source.width,
          sourceHeight: input.source.height,
          sourcePixelCount: input.source.pixelCount,
          sourceSha256: input.source.sha256,
          updatedAt: input.now,
          lastTransitionAt: input.now,
          quarantinedAt: input.now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, input.assetId),
            eq(socialMediaAssets.userId, input.userId),
            eq(socialMediaAssets.state, 'upload_pending'),
            eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to mark private media upload quarantined');
  }

  async markUploadFailed(
    input: MarkUploadFailedRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(socialMediaAssets)
        .set({
          state: 'failed',
          stateVersion: input.expectedStateVersion + 1,
          stateReasonCode: input.reasonCode,
          retentionUntil: input.now,
          updatedAt: input.now,
          lastTransitionAt: input.now,
          failedAt: input.now,
        })
        .where(
          and(
            eq(socialMediaAssets.id, input.assetId),
            eq(socialMediaAssets.userId, input.userId),
            eq(socialMediaAssets.state, 'upload_pending'),
            eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to mark private media upload failed');
  }

  async deleteOwned(
    input: DeleteUploadedAssetRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    return this.execute(
      () =>
        this.db.transaction(async (transaction) => {
          const conditions = [
            eq(socialMediaAssets.id, input.assetId),
            eq(socialMediaAssets.userId, input.userId),
            eq(socialMediaAssets.state, input.expectedState),
            eq(socialMediaAssets.stateVersion, input.expectedStateVersion),
          ];
          if (input.expectedProcessingToken) {
            conditions.push(
              eq(
                socialMediaAssets.processingToken,
                input.expectedProcessingToken,
              ),
            );
          }
          const [updated] = await transaction
            .update(socialMediaAssets)
            .set({
              state: 'deleted',
              stateVersion: input.expectedStateVersion + 1,
              stateReasonCode: 'user_deleted',
              processingToken: null,
              processingLeaseExpiresAt: null,
              publicDescriptor: null,
              retentionUntil: input.now,
              updatedAt: input.now,
              lastTransitionAt: input.now,
              deletedAt: input.now,
            })
            .where(and(...conditions))
            .returning();
          if (!updated) return null;
          await transaction
            .update(socialProfiles)
            .set({
              avatarMediaAssetId: null,
              avatarUrl: null,
              updatedAt: input.now,
            })
            .where(
              and(
                eq(socialProfiles.userId, input.userId),
                eq(socialProfiles.avatarMediaAssetId, input.assetId),
              ),
            );
          return updated;
        }),
      'Failed to delete owned uploaded media asset',
    );
  }

  async listExpiredPendingUploads(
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
              eq(socialMediaAssets.state, 'upload_pending'),
              lte(socialMediaAssets.uploadExpiresAt, now),
            ),
          )
          .orderBy(
            asc(socialMediaAssets.uploadExpiresAt),
            asc(socialMediaAssets.id),
          )
          .limit(limit),
      'Failed to load stale private media uploads',
    );
  }
}
