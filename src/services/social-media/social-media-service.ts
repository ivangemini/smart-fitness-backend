import { createHash, randomUUID } from 'node:crypto';

import type { RepositoryDb } from '../../db/repository.js';
import {
  createSocialMediaAssetInputSchema,
  SOCIAL_MEDIA_LIFECYCLE_VERSION,
  SOCIAL_MEDIA_PUBLIC_DESCRIPTOR_VERSION,
  socialMediaAssetInternalDtoSchema,
  socialMediaPublicDescriptorSchema,
  type CreateSocialMediaAssetInput,
  type SocialMediaAssetInternalDto,
  type SocialMediaPublicDescriptor,
  type SocialMediaState,
  type SocialMediaStateReasonCode,
} from '../../modules/social-media/contracts.js';
import {
  assertSocialMediaStateTransition,
  getSocialMediaTransitionTimestampField,
} from '../../modules/social-media/state-machine.js';
import {
  SocialMediaAssetRepository,
  type CreateSocialMediaAssetRowInput,
  type TransitionSocialMediaAssetRowInput,
} from '../../repositories/social-media-asset-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';

const DEFAULT_PROCESSING_LEASE_MS = 5 * 60 * 1000;
const MIN_PROCESSING_LEASE_MS = 30 * 1000;
const MAX_PROCESSING_LEASE_MS = 15 * 60 * 1000;
const MAX_STALE_RECOVERY_BATCH = 100;

export const SOCIAL_MEDIA_SERVICE_ERROR_CODES = [
  'SOCIAL_MEDIA_ASSET_NOT_FOUND',
  'SOCIAL_MEDIA_IDEMPOTENCY_KEY_REUSE',
  'SOCIAL_MEDIA_STALE_STATE',
  'SOCIAL_MEDIA_INVALID_TRANSITION',
] as const;
export type SocialMediaServiceErrorCode =
  (typeof SOCIAL_MEDIA_SERVICE_ERROR_CODES)[number];

export class SocialMediaServiceError extends Error {
  constructor(
    readonly code: SocialMediaServiceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SocialMediaServiceError';
  }
}

export type SocialMediaAssetStore = {
  getOwnedById(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow | null>;
  createOwned(
    input: CreateSocialMediaAssetRowInput,
  ): Promise<SocialMediaAssetRow>;
  transitionOwned(
    input: TransitionSocialMediaAssetRowInput,
  ): Promise<SocialMediaAssetRow | null>;
  listExpiredProcessing(
    now: Date,
    limit: number,
  ): Promise<SocialMediaAssetRow[]>;
};

export type CompleteSocialMediaProcessingInput = {
  expectedStateVersion: number;
  processingToken: string;
  nextState: 'review_required' | 'approved' | 'rejected' | 'failed';
  reasonCode: SocialMediaStateReasonCode | null;
  publicDescriptor: SocialMediaPublicDescriptor | null;
  retentionUntil?: Date | null;
  now?: Date;
};

const buildRequestHash = (input: CreateSocialMediaAssetInput): string =>
  createHash('sha256')
    .update(
      JSON.stringify({
        schemaVersion: input.schemaVersion,
        assetType: input.assetType,
      }),
    )
    .digest('hex');

const toIso = (value: Date | null): string | null =>
  value ? value.toISOString() : null;

const toInternalDto = (row: SocialMediaAssetRow): SocialMediaAssetInternalDto =>
  socialMediaAssetInternalDtoSchema.parse({
    schemaVersion: SOCIAL_MEDIA_LIFECYCLE_VERSION,
    assetId: row.id,
    ownerId: row.userId,
    assetType: row.assetType,
    state: row.state,
    stateVersion: row.stateVersion,
    stateReasonCode: row.stateReasonCode,
    processingLeaseExpiresAt: toIso(row.processingLeaseExpiresAt),
    publicDescriptor: row.publicDescriptor,
    retentionUntil: toIso(row.retentionUntil),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastTransitionAt: row.lastTransitionAt.toISOString(),
    quarantinedAt: toIso(row.quarantinedAt),
    processingStartedAt: toIso(row.processingStartedAt),
    reviewRequiredAt: toIso(row.reviewRequiredAt),
    approvedAt: toIso(row.approvedAt),
    rejectedAt: toIso(row.rejectedAt),
    failedAt: toIso(row.failedAt),
    deletedAt: toIso(row.deletedAt),
  });

const requireOwnedRow = (
  row: SocialMediaAssetRow | null,
): SocialMediaAssetRow => {
  if (!row) {
    throw new SocialMediaServiceError(
      'SOCIAL_MEDIA_ASSET_NOT_FOUND',
      'Social media asset was not found',
    );
  }
  return row;
};

export class SocialMediaService {
  constructor(private readonly store: SocialMediaAssetStore) {}

  async createOwnedAsset(
    userId: string,
    rawInput: unknown,
  ): Promise<SocialMediaAssetInternalDto> {
    const input = createSocialMediaAssetInputSchema.parse(rawInput);
    const requestHash = buildRequestHash(input);
    const row = await this.store.createOwned({
      userId,
      assetType: input.assetType,
      idempotencyKey: input.idempotencyKey,
      requestHash,
    });
    if (row.requestHash !== requestHash || row.assetType !== input.assetType) {
      throw new SocialMediaServiceError(
        'SOCIAL_MEDIA_IDEMPOTENCY_KEY_REUSE',
        'The idempotency key was already used for another media request',
      );
    }
    return toInternalDto(row);
  }

  async getOwnedAsset(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetInternalDto> {
    return toInternalDto(
      requireOwnedRow(await this.store.getOwnedById(userId, assetId)),
    );
  }

  async markQuarantined(
    userId: string,
    assetId: string,
    expectedStateVersion: number,
    now = new Date(),
  ): Promise<SocialMediaAssetInternalDto> {
    return this.transitionOwned({
      userId,
      assetId,
      expectedStateVersion,
      expectedState: 'upload_pending',
      expectedProcessingToken: null,
      nextState: 'quarantined',
      reasonCode: null,
      nextProcessingToken: null,
      nextProcessingLeaseExpiresAt: null,
      publicDescriptor: null,
      retentionUntil: null,
      now,
    });
  }

  async beginProcessing(
    userId: string,
    assetId: string,
    expectedStateVersion: number,
    options: { leaseMs?: number; now?: Date } = {},
  ): Promise<{ asset: SocialMediaAssetInternalDto; processingToken: string }> {
    const now = options.now ?? new Date();
    const leaseMs = options.leaseMs ?? DEFAULT_PROCESSING_LEASE_MS;
    if (
      leaseMs < MIN_PROCESSING_LEASE_MS ||
      leaseMs > MAX_PROCESSING_LEASE_MS
    ) {
      throw new SocialMediaServiceError(
        'SOCIAL_MEDIA_INVALID_TRANSITION',
        'Processing lease is outside the bounded range',
      );
    }
    const processingToken = randomUUID();
    const asset = await this.transitionOwned({
      userId,
      assetId,
      expectedStateVersion,
      expectedState: 'quarantined',
      expectedProcessingToken: null,
      nextState: 'processing',
      reasonCode: null,
      nextProcessingToken: processingToken,
      nextProcessingLeaseExpiresAt: new Date(now.getTime() + leaseMs),
      publicDescriptor: null,
      retentionUntil: null,
      now,
    });
    return { asset, processingToken };
  }

  async completeProcessing(
    userId: string,
    assetId: string,
    input: CompleteSocialMediaProcessingInput,
  ): Promise<SocialMediaAssetInternalDto> {
    const publicDescriptor = input.publicDescriptor
      ? socialMediaPublicDescriptorSchema.parse(input.publicDescriptor)
      : null;
    const row = requireOwnedRow(await this.store.getOwnedById(userId, assetId));
    if (
      publicDescriptor &&
      (publicDescriptor.assetId !== assetId ||
        publicDescriptor.assetType !== row.assetType ||
        publicDescriptor.schemaVersion !==
          SOCIAL_MEDIA_PUBLIC_DESCRIPTOR_VERSION)
    ) {
      throw new SocialMediaServiceError(
        'SOCIAL_MEDIA_INVALID_TRANSITION',
        'Public descriptor does not belong to this media asset',
      );
    }
    return this.transitionOwned({
      userId,
      assetId,
      expectedStateVersion: input.expectedStateVersion,
      expectedState: 'processing',
      expectedProcessingToken: input.processingToken,
      nextState: input.nextState,
      reasonCode: input.reasonCode,
      nextProcessingToken: null,
      nextProcessingLeaseExpiresAt: null,
      publicDescriptor,
      retentionUntil: input.retentionUntil ?? null,
      now: input.now ?? new Date(),
    });
  }

  async retryFailed(
    userId: string,
    assetId: string,
    expectedStateVersion: number,
    now = new Date(),
  ): Promise<SocialMediaAssetInternalDto> {
    return this.transitionOwned({
      userId,
      assetId,
      expectedStateVersion,
      expectedState: 'failed',
      expectedProcessingToken: null,
      nextState: 'upload_pending',
      reasonCode: null,
      nextProcessingToken: null,
      nextProcessingLeaseExpiresAt: null,
      publicDescriptor: null,
      retentionUntil: null,
      now,
    });
  }

  async deleteOwnedAsset(
    userId: string,
    assetId: string,
    expectedStateVersion: number,
    now = new Date(),
  ): Promise<SocialMediaAssetInternalDto> {
    const row = requireOwnedRow(await this.store.getOwnedById(userId, assetId));
    if (row.stateVersion !== expectedStateVersion) {
      throw new SocialMediaServiceError(
        'SOCIAL_MEDIA_STALE_STATE',
        'Social media asset state changed before deletion',
      );
    }
    if (row.state === 'deleted') return toInternalDto(row);
    return this.transitionOwned({
      userId,
      assetId,
      expectedStateVersion,
      expectedState: row.state,
      expectedProcessingToken:
        row.state === 'processing' ? row.processingToken : null,
      nextState: 'deleted',
      reasonCode: 'user_deleted',
      nextProcessingToken: null,
      nextProcessingLeaseExpiresAt: null,
      publicDescriptor: null,
      retentionUntil: now,
      now,
    });
  }

  async recoverStaleProcessing(now = new Date(), limit = 25): Promise<number> {
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > MAX_STALE_RECOVERY_BATCH
    ) {
      throw new SocialMediaServiceError(
        'SOCIAL_MEDIA_INVALID_TRANSITION',
        'Stale recovery batch limit is invalid',
      );
    }
    const staleRows = await this.store.listExpiredProcessing(now, limit);
    let recovered = 0;
    for (const row of staleRows) {
      if (!row.processingToken) continue;
      try {
        await this.transitionOwned({
          userId: row.userId,
          assetId: row.id,
          expectedStateVersion: row.stateVersion,
          expectedState: 'processing',
          expectedProcessingToken: row.processingToken,
          nextState: 'quarantined',
          reasonCode: 'worker_lease_expired',
          nextProcessingToken: null,
          nextProcessingLeaseExpiresAt: null,
          publicDescriptor: null,
          retentionUntil: row.retentionUntil,
          now,
        });
        recovered += 1;
      } catch (error) {
        if (
          error instanceof SocialMediaServiceError &&
          error.code === 'SOCIAL_MEDIA_STALE_STATE'
        ) {
          continue;
        }
        throw error;
      }
    }
    return recovered;
  }

  private async transitionOwned(input: {
    userId: string;
    assetId: string;
    expectedStateVersion: number;
    expectedState: SocialMediaState;
    expectedProcessingToken: string | null;
    nextState: SocialMediaState;
    reasonCode: SocialMediaStateReasonCode | null;
    nextProcessingToken: string | null;
    nextProcessingLeaseExpiresAt: Date | null;
    publicDescriptor: SocialMediaPublicDescriptor | null;
    retentionUntil: Date | null;
    now: Date;
  }): Promise<SocialMediaAssetInternalDto> {
    try {
      assertSocialMediaStateTransition({
        from: input.expectedState,
        to: input.nextState,
        reasonCode: input.reasonCode,
        hasProcessingToken: input.expectedProcessingToken !== null,
        hasPublicDescriptor: input.publicDescriptor !== null,
      });
    } catch (error) {
      throw new SocialMediaServiceError(
        'SOCIAL_MEDIA_INVALID_TRANSITION',
        error instanceof Error ? error.message : 'Invalid media transition',
      );
    }
    const updated = await this.store.transitionOwned({
      assetId: input.assetId,
      userId: input.userId,
      expectedState: input.expectedState,
      expectedStateVersion: input.expectedStateVersion,
      expectedProcessingToken: input.expectedProcessingToken,
      nextState: input.nextState,
      nextStateReasonCode: input.reasonCode,
      nextProcessingToken: input.nextProcessingToken,
      nextProcessingLeaseExpiresAt: input.nextProcessingLeaseExpiresAt,
      nextPublicDescriptor: input.publicDescriptor,
      nextRetentionUntil: input.retentionUntil,
      transitionAt: input.now,
      timestampField: getSocialMediaTransitionTimestampField(input.nextState),
    });
    if (!updated) {
      throw new SocialMediaServiceError(
        'SOCIAL_MEDIA_STALE_STATE',
        'Social media asset state changed before the transition completed',
      );
    }
    return toInternalDto(updated);
  }
}

export const createSocialMediaService = (
  db: RepositoryDb,
): SocialMediaService =>
  new SocialMediaService(new SocialMediaAssetRepository(db));
