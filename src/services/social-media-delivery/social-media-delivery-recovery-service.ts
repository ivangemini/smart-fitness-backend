import {
  buildManagedMediaAssetPrefix,
  type ManagedMediaDeliveryProvider,
} from '../../modules/media-delivery/index.js';
import type { SocialMediaDeliveryRepository } from '../../repositories/social-media-delivery-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';

export const SOCIAL_MEDIA_DELIVERY_RECOVERY_ERROR_CODES = [
  'SOCIAL_MEDIA_DELIVERY_RECOVERY_ASSET_NOT_FOUND',
  'SOCIAL_MEDIA_DELIVERY_RECOVERY_NOT_READY',
  'SOCIAL_MEDIA_DELIVERY_RECOVERY_PROVIDER_UNAVAILABLE',
  'SOCIAL_MEDIA_DELIVERY_RECOVERY_STALE_RESULT',
] as const;

export type SocialMediaDeliveryRecoveryErrorCode =
  (typeof SOCIAL_MEDIA_DELIVERY_RECOVERY_ERROR_CODES)[number];

export class SocialMediaDeliveryRecoveryError extends Error {
  constructor(
    readonly code: SocialMediaDeliveryRecoveryErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SocialMediaDeliveryRecoveryError';
  }
}

export type SocialMediaDeliveryRecoveryStore = Pick<
  SocialMediaDeliveryRepository,
  'getOwnedById' | 'recoverExpired'
>;

export type SocialMediaDeliveryRecoveryOptions = {
  now?: () => Date;
};

const requireOwnedRow = (
  row: SocialMediaAssetRow | null,
): SocialMediaAssetRow => {
  if (!row) {
    throw new SocialMediaDeliveryRecoveryError(
      'SOCIAL_MEDIA_DELIVERY_RECOVERY_ASSET_NOT_FOUND',
      'Social media delivery recovery asset was not found',
    );
  }
  return row;
};

const hasApprovedModeration = (row: SocialMediaAssetRow): boolean =>
  row.mediaModerationDecision === 'allow' ||
  row.manualReviewDecision === 'allow';

const isRecoveredRow = (row: SocialMediaAssetRow): boolean =>
  row.state === 'quarantined' &&
  row.stateReasonCode === 'worker_lease_expired' &&
  row.processingToken === null &&
  row.processingLeaseExpiresAt === null &&
  row.publicDescriptor === null &&
  hasApprovedModeration(row);

export class SocialMediaDeliveryRecoveryService {
  private readonly now: () => Date;

  constructor(
    private readonly store: SocialMediaDeliveryRecoveryStore,
    private readonly delivery: ManagedMediaDeliveryProvider,
    options: SocialMediaDeliveryRecoveryOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
  }

  async recoverExpiredOwnedAsset(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow> {
    const existing = requireOwnedRow(
      await this.store.getOwnedById(userId, assetId),
    );
    if (isRecoveredRow(existing)) return existing;

    const now = this.now();
    if (
      existing.state !== 'processing' ||
      existing.processingToken === null ||
      existing.processingLeaseExpiresAt === null ||
      existing.processingLeaseExpiresAt.getTime() > now.getTime() ||
      existing.publicDescriptor !== null ||
      !hasApprovedModeration(existing)
    ) {
      throw new SocialMediaDeliveryRecoveryError(
        'SOCIAL_MEDIA_DELIVERY_RECOVERY_NOT_READY',
        'Social media delivery processing lease is not expired',
      );
    }

    try {
      await this.delivery.deleteImmutableObjectsByPrefix(
        buildManagedMediaAssetPrefix(assetId),
      );
    } catch {
      throw new SocialMediaDeliveryRecoveryError(
        'SOCIAL_MEDIA_DELIVERY_RECOVERY_PROVIDER_UNAVAILABLE',
        'Immutable media delivery cleanup failed',
      );
    }

    const recovered = await this.store.recoverExpired(existing, now);
    if (recovered) return recovered;

    const replay = requireOwnedRow(
      await this.store.getOwnedById(userId, assetId),
    );
    if (
      isRecoveredRow(replay) &&
      replay.stateVersion === existing.stateVersion + 1
    ) {
      return replay;
    }

    throw new SocialMediaDeliveryRecoveryError(
      'SOCIAL_MEDIA_DELIVERY_RECOVERY_STALE_RESULT',
      'Social media delivery recovery was superseded',
    );
  }
}
