import { randomUUID } from 'node:crypto';

import type { RepositoryDb } from '../db/repository.js';
import { SocialMediaDeliveryRepository } from '../repositories/social-media-delivery-repository.js';
import type { SocialMediaAssetRow } from '../schema/social-media-assets.js';
import type { StagingManagedMediaExpiredDeliveryLease } from './staging-managed-media-delivery-recovery.js';

const DEFAULT_LEASE_MS = 30_000;
const MIN_LEASE_MS = 30_000;
const MAX_LEASE_MS = 15 * 60 * 1000;

export const STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_ERROR_CODES = [
  'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_ASSET_NOT_FOUND',
  'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_NOT_READY',
  'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_STALE_RESULT',
] as const;

export type StagingManagedMediaDeliveryPreparationErrorCode =
  (typeof STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_ERROR_CODES)[number];

export class StagingManagedMediaDeliveryPreparationError extends Error {
  constructor(
    readonly code: StagingManagedMediaDeliveryPreparationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'StagingManagedMediaDeliveryPreparationError';
  }
}

export type StagingManagedMediaDeliveryPreparationResult = {
  lease: StagingManagedMediaExpiredDeliveryLease;
  leaseExpiresAt: Date;
};

export type StagingManagedMediaDeliveryPreparationAdapter = {
  prepareOwnedRecoveryLease(
    ownerId: string,
    assetId: string,
  ): Promise<StagingManagedMediaDeliveryPreparationResult>;
};

export type StagingManagedMediaDeliveryPreparationStore = Pick<
  SocialMediaDeliveryRepository,
  'getOwnedById' | 'claimOwned'
>;

export type StagingManagedMediaDeliveryPreparationOptions = {
  leaseMs?: number;
  now?: () => Date;
  createProcessingToken?: () => string;
};

const requireOwnedRow = (
  row: SocialMediaAssetRow | null,
): SocialMediaAssetRow => {
  if (!row) {
    throw new StagingManagedMediaDeliveryPreparationError(
      'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_ASSET_NOT_FOUND',
      'Synthetic managed-media delivery asset was not found',
    );
  }
  return row;
};

const hasApprovedModerationMaster = (row: SocialMediaAssetRow): boolean =>
  row.mediaModerationDecision === 'allow' &&
  row.normalizedMasterObjectKey !== null &&
  row.normalizedMediaType === 'image/jpeg' &&
  row.normalizedByteSize !== null &&
  row.normalizedWidth !== null &&
  row.normalizedHeight !== null &&
  row.normalizedSha256 !== null;

const hasExactDeliveryPrerequisites = (row: SocialMediaAssetRow): boolean =>
  hasApprovedModerationMaster(row) &&
  row.publicDescriptor === null &&
  row.deliveryGeneratedAt === null;

const hasBoundedMonotonicLease = (
  row: SocialMediaAssetRow,
  now: Date,
): boolean => {
  if (
    row.processingStartedAt === null ||
    row.deliveryStartedAt === null ||
    row.processingLeaseExpiresAt === null
  ) {
    return false;
  }
  const processingStartedAt = row.processingStartedAt.getTime();
  const deliveryStartedAt = row.deliveryStartedAt.getTime();
  const leaseExpiresAt = row.processingLeaseExpiresAt.getTime();
  const durationMs = leaseExpiresAt - processingStartedAt;
  return (
    Number.isFinite(processingStartedAt) &&
    Number.isFinite(deliveryStartedAt) &&
    Number.isFinite(leaseExpiresAt) &&
    processingStartedAt <= now.getTime() &&
    deliveryStartedAt === processingStartedAt &&
    durationMs >= MIN_LEASE_MS &&
    durationMs <= MAX_LEASE_MS
  );
};

const isExactBoundedProcessing = (
  row: SocialMediaAssetRow,
  now: Date,
  expectedStateVersion: number,
): boolean =>
  row.state === 'processing' &&
  row.stateVersion === expectedStateVersion &&
  row.processingToken !== null &&
  row.deliveryVersion === 1 &&
  hasExactDeliveryPrerequisites(row) &&
  hasBoundedMonotonicLease(row, now);

const toResult = (
  row: SocialMediaAssetRow,
): StagingManagedMediaDeliveryPreparationResult => ({
  lease: {
    assetId: row.id,
    assetType: row.assetType,
    stateVersion: row.stateVersion,
  },
  leaseExpiresAt: new Date(row.processingLeaseExpiresAt!),
});

export class StagingManagedMediaDeliveryRecoveryPreparationService implements StagingManagedMediaDeliveryPreparationAdapter {
  private readonly leaseMs: number;
  private readonly now: () => Date;
  private readonly createProcessingToken: () => string;

  constructor(
    private readonly store: StagingManagedMediaDeliveryPreparationStore,
    options: StagingManagedMediaDeliveryPreparationOptions = {},
  ) {
    this.leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
    if (this.leaseMs < MIN_LEASE_MS || this.leaseMs > MAX_LEASE_MS) {
      throw new Error('Synthetic delivery lease is outside bounded limits');
    }
    this.now = options.now ?? (() => new Date());
    this.createProcessingToken = options.createProcessingToken ?? randomUUID;
  }

  async prepareOwnedRecoveryLease(
    userId: string,
    assetId: string,
  ): Promise<StagingManagedMediaDeliveryPreparationResult> {
    const existing = requireOwnedRow(
      await this.store.getOwnedById(userId, assetId),
    );
    const now = this.now();

    if (isExactBoundedProcessing(existing, now, existing.stateVersion)) {
      return toResult(existing);
    }

    if (
      existing.state !== 'quarantined' ||
      existing.processingToken !== null ||
      existing.processingLeaseExpiresAt !== null ||
      !hasExactDeliveryPrerequisites(existing)
    ) {
      throw new StagingManagedMediaDeliveryPreparationError(
        'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_NOT_READY',
        'Synthetic managed-media asset is not ready for delivery recovery',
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
    if (
      isExactBoundedProcessing(replay, now, existing.stateVersion + 1)
    ) {
      return toResult(replay);
    }

    throw new StagingManagedMediaDeliveryPreparationError(
      'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_STALE_RESULT',
      'Synthetic delivery processing claim was superseded',
    );
  }
}

export const createStagingManagedMediaDeliveryRecoveryPreparationService = (
  db: RepositoryDb,
  options: StagingManagedMediaDeliveryPreparationOptions = {},
): StagingManagedMediaDeliveryRecoveryPreparationService =>
  new StagingManagedMediaDeliveryRecoveryPreparationService(
    new SocialMediaDeliveryRepository(db),
    options,
  );
