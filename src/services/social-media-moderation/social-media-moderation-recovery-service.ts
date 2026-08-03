import type { SocialMediaModerationRepository } from '../../repositories/social-media-moderation-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';

export const SOCIAL_MEDIA_MODERATION_RECOVERY_ERROR_CODES = [
  'SOCIAL_MEDIA_MODERATION_RECOVERY_ASSET_NOT_FOUND',
  'SOCIAL_MEDIA_MODERATION_RECOVERY_NOT_READY',
  'SOCIAL_MEDIA_MODERATION_RECOVERY_STALE_RESULT',
] as const;

export type SocialMediaModerationRecoveryErrorCode =
  (typeof SOCIAL_MEDIA_MODERATION_RECOVERY_ERROR_CODES)[number];

export class SocialMediaModerationRecoveryError extends Error {
  constructor(
    readonly code: SocialMediaModerationRecoveryErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SocialMediaModerationRecoveryError';
  }
}

export type SocialMediaModerationRecoveryStore = Pick<
  SocialMediaModerationRepository,
  'getOwnedById' | 'recoverExpired'
>;

export type SocialMediaModerationRecoveryOptions = {
  now?: () => Date;
};

const requireOwnedRow = (
  row: SocialMediaAssetRow | null,
): SocialMediaAssetRow => {
  if (!row) {
    throw new SocialMediaModerationRecoveryError(
      'SOCIAL_MEDIA_MODERATION_RECOVERY_ASSET_NOT_FOUND',
      'Social media moderation recovery asset was not found',
    );
  }
  return row;
};

const isRecoveredRow = (row: SocialMediaAssetRow): boolean =>
  row.state === 'quarantined' &&
  row.stateReasonCode === 'worker_lease_expired' &&
  row.processingToken === null &&
  row.processingLeaseExpiresAt === null &&
  row.mediaModerationDecision === null;

export class SocialMediaModerationRecoveryService {
  private readonly now: () => Date;

  constructor(
    private readonly store: SocialMediaModerationRecoveryStore,
    options: SocialMediaModerationRecoveryOptions = {},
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
      existing.processingLeaseExpiresAt.getTime() > now.getTime()
    ) {
      throw new SocialMediaModerationRecoveryError(
        'SOCIAL_MEDIA_MODERATION_RECOVERY_NOT_READY',
        'Social media moderation processing lease is not expired',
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

    throw new SocialMediaModerationRecoveryError(
      'SOCIAL_MEDIA_MODERATION_RECOVERY_STALE_RESULT',
      'Social media moderation recovery was superseded',
    );
  }
}
