import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import { buildManagedMediaAssetPrefix } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type { SocialMediaCleanupRepository } from '../../repositories/social-media-cleanup-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';

const MAX_CLEANUP_BATCH = 100;

export const SOCIAL_MEDIA_CLEANUP_ERROR_CODES = [
  'SOCIAL_MEDIA_CLEANUP_PRIVATE_STORAGE_UNAVAILABLE',
  'SOCIAL_MEDIA_CLEANUP_DELIVERY_UNAVAILABLE',
  'SOCIAL_MEDIA_CLEANUP_STALE_STATE',
] as const;
export type SocialMediaCleanupErrorCode =
  (typeof SOCIAL_MEDIA_CLEANUP_ERROR_CODES)[number];

export class SocialMediaCleanupError extends Error {
  constructor(
    readonly code: SocialMediaCleanupErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SocialMediaCleanupError';
  }
}

export type SocialMediaCleanupStore = Pick<
  SocialMediaCleanupRepository,
  | 'getOwnedById'
  | 'markAllOwnedDeletedForAccount'
  | 'markOriginCleanup'
  | 'markDeliveryCleanup'
  | 'listTerminalCleanupCandidates'
>;

export class SocialMediaCleanupService {
  constructor(
    private readonly store: SocialMediaCleanupStore,
    private readonly privateStorage?: PrivateObjectStorageProvider,
    private readonly delivery?: ManagedMediaDeliveryProvider,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async cleanupApprovedOrigin(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow> {
    const row = await this.requireOwned(userId, assetId);
    if (row.state !== 'approved') {
      throw new SocialMediaCleanupError(
        'SOCIAL_MEDIA_CLEANUP_STALE_STATE',
        'Media asset is not approved for origin cleanup',
      );
    }
    await this.deletePrivateOrigins(row);
    if (!row.normalizedAt) return row;
    return (
      (await this.store.markOriginCleanup(userId, assetId, this.now())) ?? row
    );
  }

  async cleanupDeletedAsset(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow> {
    let row = await this.requireOwned(userId, assetId);
    if (row.state !== 'deleted') {
      throw new SocialMediaCleanupError(
        'SOCIAL_MEDIA_CLEANUP_STALE_STATE',
        'Media asset is not deleted',
      );
    }
    await this.deletePrivateOrigins(row);
    await this.deleteDeliveryPrefixIfStarted(row);
    const now = this.now();
    if (row.normalizedAt && !row.originCleanupAt) {
      row = (await this.store.markOriginCleanup(userId, assetId, now)) ?? row;
    }
    if (row.deliveryStartedAt && !row.deliveryCleanupAt) {
      row = (await this.store.markDeliveryCleanup(userId, assetId, now)) ?? row;
    }
    return row;
  }

  async prepareAccountDeletion(userId: string): Promise<void> {
    const rows = await this.store.markAllOwnedDeletedForAccount(
      userId,
      this.now(),
    );
    for (const row of rows) {
      await this.deletePrivateOrigins(row);
      await this.deleteDeliveryPrefixIfStarted(row);
      const now = this.now();
      if (row.normalizedAt && !row.originCleanupAt) {
        await this.store.markOriginCleanup(userId, row.id, now);
      }
      if (row.deliveryStartedAt && !row.deliveryCleanupAt) {
        await this.store.markDeliveryCleanup(userId, row.id, now);
      }
    }
  }

  async cleanupTerminalBatch(limit = 25): Promise<number> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CLEANUP_BATCH) {
      throw new Error('Media cleanup batch limit is invalid');
    }
    const rows = await this.store.listTerminalCleanupCandidates(
      this.now(),
      limit,
    );
    let cleaned = 0;
    for (const row of rows) {
      if (row.state === 'approved') {
        await this.cleanupApprovedOrigin(row.userId, row.id);
      } else if (row.state === 'deleted') {
        await this.cleanupDeletedAsset(row.userId, row.id);
      } else {
        await this.deletePrivateOrigins(row);
        if (row.normalizedAt && !row.originCleanupAt) {
          await this.store.markOriginCleanup(row.userId, row.id, this.now());
        }
      }
      cleaned += 1;
    }
    return cleaned;
  }

  private async requireOwned(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow> {
    const row = await this.store.getOwnedById(userId, assetId);
    if (!row) {
      throw new SocialMediaCleanupError(
        'SOCIAL_MEDIA_CLEANUP_STALE_STATE',
        'Media asset no longer exists',
      );
    }
    return row;
  }

  private async deletePrivateOrigins(row: SocialMediaAssetRow): Promise<void> {
    const keys = [
      row.quarantineObjectKey,
      row.normalizedMasterObjectKey,
    ].filter((value): value is string => value !== null);
    if (keys.length === 0) return;
    if (!this.privateStorage) {
      throw new SocialMediaCleanupError(
        'SOCIAL_MEDIA_CLEANUP_PRIVATE_STORAGE_UNAVAILABLE',
        'Private media storage is unavailable for cleanup',
      );
    }
    try {
      for (const objectKey of new Set(keys)) {
        await this.privateStorage.deletePrivateObject(objectKey);
      }
    } catch {
      throw new SocialMediaCleanupError(
        'SOCIAL_MEDIA_CLEANUP_PRIVATE_STORAGE_UNAVAILABLE',
        'Private media origin cleanup failed',
      );
    }
  }

  private async deleteDeliveryPrefixIfStarted(
    row: SocialMediaAssetRow,
  ): Promise<void> {
    if (!row.deliveryStartedAt) return;
    if (!this.delivery) {
      throw new SocialMediaCleanupError(
        'SOCIAL_MEDIA_CLEANUP_DELIVERY_UNAVAILABLE',
        'Managed media delivery is unavailable for cleanup',
      );
    }
    try {
      await this.delivery.deleteImmutableObjectsByPrefix(
        buildManagedMediaAssetPrefix(row.id),
      );
    } catch {
      throw new SocialMediaCleanupError(
        'SOCIAL_MEDIA_CLEANUP_DELIVERY_UNAVAILABLE',
        'Managed media delivery cleanup failed',
      );
    }
  }
}
