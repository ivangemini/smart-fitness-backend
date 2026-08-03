import { randomUUID } from 'node:crypto';

import type { SocialMediaModerationRepository } from '../repositories/social-media-moderation-repository.js';
import type { SocialMediaAssetRow } from '../schema/social-media-assets.js';
import type { StagingManagedMediaExpiredProcessingLease } from './staging-managed-media-moderation-recovery.js';

const DEFAULT_LEASE_MS = 30_000;
const MIN_LEASE_MS = 30_000;
const MAX_LEASE_MS = 15 * 60 * 1000;

export const STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_ERROR_CODES = [
  'STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_ASSET_NOT_FOUND',
  'STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_NOT_READY',
  'STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_STALE_RESULT',
] as const;

export type StagingManagedMediaModerationPreparationErrorCode =
  (typeof STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_ERROR_CODES)[number];

export class StagingManagedMediaModerationPreparationError extends Error {
  constructor(
    readonly code: StagingManagedMediaModerationPreparationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'StagingManagedMediaModerationPreparationError';
  }
}

export type StagingManagedMediaModerationPreparationResult = {
  lease: StagingManagedMediaExpiredProcessingLease;
  leaseExpiresAt: Date;
};

export type StagingManagedMediaModerationPreparationAdapter = {
  prepareOwnedRecoveryLease(
    ownerId: string,
    assetId: string,
  ): Promise<StagingManagedMediaModerationPreparationResult>;
};

export type StagingManagedMediaModerationPreparationStore = Pick<
  SocialMediaModerationRepository,
  'getOwnedById' | 'claimOwned'
>;

export type StagingManagedMediaModerationPreparationOptions = {
  leaseMs?: number;
  now?: () => Date;
  createProcessingToken?: () => string;
};

const requireOwnedRow = (
  row: SocialMediaAssetRow | null,
): SocialMediaAssetRow => {
  if (!row) {
    throw new StagingManagedMediaModerationPreparationError(
      'STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_ASSET_NOT_FOUND',
      'Synthetic managed-media asset was not found',
    );
  }
  return row;
};

const hasValidatedSource = (row: SocialMediaAssetRow): boolean =>
  row.quarantineObjectKey !== null &&
  row.validatedMediaType !== null &&
  row.validatedByteSize !== null &&
  row.sourceSha256 !== null;

const isExactBoundedProcessing = (
  row: SocialMediaAssetRow,
  now: Date,
  expectedStateVersion: number,
): boolean =>
  row.state === 'processing' &&
  row.stateVersion === expectedStateVersion &&
  row.processingToken !== null &&
  row.processingLeaseExpiresAt !== null &&
  row.processingLeaseExpiresAt.getTime() <= now.getTime() + MAX_LEASE_MS &&
  row.mediaModerationDecision === null &&
  hasValidatedSource(row);

const toResult = (
  row: SocialMediaAssetRow,
): StagingManagedMediaModerationPreparationResult => ({
  lease: {
    assetId: row.id,
    assetType: row.assetType,
    stateVersion: row.stateVersion,
  },
  leaseExpiresAt: new Date(row.processingLeaseExpiresAt!),
});

export class StagingManagedMediaModerationRecoveryPreparationService
  implements StagingManagedMediaModerationPreparationAdapter
{
  private readonly leaseMs: number;
  private readonly now: () => Date;
  private readonly createProcessingToken: () => string;

  constructor(
    private readonly store: StagingManagedMediaModerationPreparationStore,
    options: StagingManagedMediaModerationPreparationOptions = {},
  ) {
    this.leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
    if (this.leaseMs < MIN_LEASE_MS || this.leaseMs > MAX_LEASE_MS) {
      throw new Error('Synthetic moderation lease is outside bounded limits');
    }
    this.now = options.now ?? (() => new Date());
    this.createProcessingToken = options.createProcessingToken ?? randomUUID;
  }

  async prepareOwnedRecoveryLease(
    userId: string,
    assetId: string,
  ): Promise<StagingManagedMediaModerationPreparationResult> {
    const existing = requireOwnedRow(
      await this.store.getOwnedById(userId, assetId),
    );
    const now = this.now();

    if (isExactBoundedProcessing(existing, now, existing.stateVersion)) {
      return toResult(existing);
    }

    if (
      existing.state !== 'quarantined' ||
      existing.mediaModerationDecision !== null ||
      !hasValidatedSource(existing)
    ) {
      throw new StagingManagedMediaModerationPreparationError(
        'STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_NOT_READY',
        'Synthetic managed-media asset is not ready for moderation recovery',
      );
    }

    const leaseExpiresAt = new Date(now.getTime() + this.leaseMs);
    const claimed = await this.store.claimOwned({
      assetId,
      userId,
      expectedStateVersion: existing.stateVersion,
      processingToken: this.createProcessingToken(),
      leaseExpiresAt,
      now,
    });
    if (
      claimed &&
      isExactBoundedProcessing(claimed, now, existing.stateVersion + 1)
    ) {
      return toResult(claimed);
    }

    const replay = requireOwnedRow(
      await this.store.getOwnedById(userId, assetId),
    );
    if (isExactBoundedProcessing(replay, now, existing.stateVersion + 1)) {
      return toResult(replay);
    }

    throw new StagingManagedMediaModerationPreparationError(
      'STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_STALE_RESULT',
      'Synthetic moderation processing claim was superseded',
    );
  }
}
