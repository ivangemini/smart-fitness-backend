import { createHash, randomUUID } from 'node:crypto';

import {
  buildManagedMediaAssetPrefix,
  buildManagedMediaVariantObjectKey,
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
  type ManagedMediaDeliveryProvider,
} from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import {
  SOCIAL_MEDIA_PUBLIC_DESCRIPTOR_VERSION,
  socialMediaPublicDescriptorSchema,
  type SocialMediaPublicDescriptor,
  type SocialMediaVariant,
  type SocialMediaVariantName,
} from '../../modules/social-media/contracts.js';
import type { SocialMediaImageDerivativeGenerator } from '../../modules/social-media/image-derivative-generator.js';
import type { SocialMediaDeliveryRepository } from '../../repositories/social-media-delivery-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import type { SocialMediaCleanupService } from '../social-media-cleanup/index.js';

const DEFAULT_LEASE_MS = 5 * 60 * 1000;
const MIN_LEASE_MS = 30 * 1000;
const MAX_LEASE_MS = 15 * 60 * 1000;
const MAX_BATCH = 100;
const MAX_MASTER_BYTES = 8 * 1024 * 1024;

export const SOCIAL_MEDIA_DELIVERY_ERROR_CODES = [
  'SOCIAL_MEDIA_DELIVERY_ASSET_NOT_FOUND',
  'SOCIAL_MEDIA_DELIVERY_NOT_READY',
  'SOCIAL_MEDIA_DELIVERY_STALE_RESULT',
  'SOCIAL_MEDIA_DELIVERY_PRIVATE_STORAGE_UNAVAILABLE',
  'SOCIAL_MEDIA_DELIVERY_GENERATION_FAILED',
  'SOCIAL_MEDIA_DELIVERY_PROVIDER_UNAVAILABLE',
] as const;
export type SocialMediaDeliveryErrorCode =
  (typeof SOCIAL_MEDIA_DELIVERY_ERROR_CODES)[number];

export class SocialMediaDeliveryWorkerError extends Error {
  constructor(
    readonly code: SocialMediaDeliveryErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SocialMediaDeliveryWorkerError';
  }
}

export type SocialMediaDeliveryStore = Pick<
  SocialMediaDeliveryRepository,
  | 'getOwnedById'
  | 'claimOwned'
  | 'completeOwned'
  | 'releaseOwned'
  | 'listReady'
  | 'listExpiredProcessing'
  | 'recoverExpired'
>;

export type SocialMediaDeliveryWorkerOptions = {
  leaseMs?: number;
  now?: () => Date;
};

const requireOwnedRow = (
  row: SocialMediaAssetRow | null,
): SocialMediaAssetRow => {
  if (!row) {
    throw new SocialMediaDeliveryWorkerError(
      'SOCIAL_MEDIA_DELIVERY_ASSET_NOT_FOUND',
      'Managed media asset was not found',
    );
  }
  return row;
};

export const hasApprovedSocialMediaModeration = (
  row: Pick<
    SocialMediaAssetRow,
    'mediaModerationDecision' | 'manualReviewDecision'
  >,
): boolean =>
  row.mediaModerationDecision === 'allow' ||
  row.manualReviewDecision === 'allow';

const requireModerationMaster = (row: SocialMediaAssetRow) => {
  if (
    !hasApprovedSocialMediaModeration(row) ||
    !row.normalizedMasterObjectKey ||
    row.normalizedMediaType !== 'image/jpeg' ||
    !row.normalizedByteSize ||
    !row.normalizedWidth ||
    !row.normalizedHeight ||
    !row.normalizedSha256
  ) {
    throw new SocialMediaDeliveryWorkerError(
      'SOCIAL_MEDIA_DELIVERY_NOT_READY',
      'Managed media asset has no approved private moderation master',
    );
  }
  return {
    objectKey: row.normalizedMasterObjectKey,
    byteSize: row.normalizedByteSize,
    width: row.normalizedWidth,
    height: row.normalizedHeight,
    sha256: row.normalizedSha256,
  };
};

export class SocialMediaDeliveryWorker {
  private readonly leaseMs: number;
  private readonly now: () => Date;

  constructor(
    private readonly store: SocialMediaDeliveryStore,
    private readonly privateStorage: PrivateObjectStorageProvider,
    private readonly delivery: ManagedMediaDeliveryProvider,
    private readonly generator: SocialMediaImageDerivativeGenerator,
    private readonly cleanup: SocialMediaCleanupService,
    options: SocialMediaDeliveryWorkerOptions = {},
  ) {
    this.leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
    if (this.leaseMs < MIN_LEASE_MS || this.leaseMs > MAX_LEASE_MS) {
      throw new Error('Media delivery lease is outside bounded limits');
    }
    this.now = options.now ?? (() => new Date());
  }

  async processOwnedAsset(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow> {
    const existing = requireOwnedRow(
      await this.store.getOwnedById(userId, assetId),
    );
    if (existing.state === 'approved' && existing.publicDescriptor) {
      if (!existing.originCleanupAt) {
        return this.cleanup.cleanupApprovedOrigin(userId, assetId);
      }
      return existing;
    }
    if (existing.state !== 'quarantined') {
      throw new SocialMediaDeliveryWorkerError(
        'SOCIAL_MEDIA_DELIVERY_NOT_READY',
        'Managed media asset is not ready for derivative generation',
      );
    }
    const master = requireModerationMaster(existing);
    const startedAt = this.now();
    const processingToken = randomUUID();
    const claimed = await this.store.claimOwned({
      assetId,
      userId,
      expectedStateVersion: existing.stateVersion,
      processingToken,
      leaseExpiresAt: new Date(startedAt.getTime() + this.leaseMs),
      now: startedAt,
    });
    if (!claimed) {
      const replay = requireOwnedRow(
        await this.store.getOwnedById(userId, assetId),
      );
      if (replay.state === 'approved' && replay.publicDescriptor) return replay;
      throw new SocialMediaDeliveryWorkerError(
        'SOCIAL_MEDIA_DELIVERY_STALE_RESULT',
        'Managed media asset was claimed by another delivery worker',
      );
    }

    let approved: SocialMediaAssetRow;
    try {
      await this.deleteDeliveryPrefix(claimed);
      const body = await this.readMaster(master);
      const generated = await this.generator.generate({
        assetType: claimed.assetType,
        body,
      });
      const publicDescriptor = await this.publishVariants(claimed, generated);
      const completed = await this.store.completeOwned({
        assetId,
        userId,
        expectedStateVersion: claimed.stateVersion,
        processingToken,
        publicDescriptor,
        now: this.now(),
      });
      if (!completed) {
        await this.deleteDeliveryPrefixIfUnowned(claimed, processingToken);
        throw new SocialMediaDeliveryWorkerError(
          'SOCIAL_MEDIA_DELIVERY_STALE_RESULT',
          'Managed media variants were produced by a stale worker',
        );
      }
      approved = completed;
    } catch (error) {
      if (
        error instanceof SocialMediaDeliveryWorkerError &&
        error.code === 'SOCIAL_MEDIA_DELIVERY_STALE_RESULT'
      ) {
        throw error;
      }
      await this.deleteDeliveryPrefixIfUnowned(claimed, processingToken);
      const released = await this.store.releaseOwned({
        assetId,
        userId,
        expectedStateVersion: claimed.stateVersion,
        processingToken,
        now: this.now(),
      });
      if (!released) {
        throw new SocialMediaDeliveryWorkerError(
          'SOCIAL_MEDIA_DELIVERY_STALE_RESULT',
          'Stale delivery worker could not release its claim',
        );
      }
      if (error instanceof SocialMediaDeliveryWorkerError) throw error;
      throw new SocialMediaDeliveryWorkerError(
        'SOCIAL_MEDIA_DELIVERY_GENERATION_FAILED',
        'Managed media derivative generation failed',
      );
    }

    if (!approved.originCleanupAt) {
      return this.cleanup.cleanupApprovedOrigin(userId, assetId);
    }
    return approved;
  }

  async processReadyBatch(limit = 25): Promise<number> {
    this.assertBatchLimit(limit);
    const rows = await this.store.listReady(limit);
    let processed = 0;
    for (const row of rows) {
      try {
        await this.processOwnedAsset(row.userId, row.id);
        processed += 1;
      } catch (error) {
        if (
          error instanceof SocialMediaDeliveryWorkerError &&
          error.code === 'SOCIAL_MEDIA_DELIVERY_STALE_RESULT'
        ) {
          continue;
        }
        throw error;
      }
    }
    return processed;
  }

  async recoverExpiredProcessing(limit = 25): Promise<number> {
    this.assertBatchLimit(limit);
    const now = this.now();
    const rows = await this.store.listExpiredProcessing(now, limit);
    let recovered = 0;
    for (const row of rows) {
      await this.deleteDeliveryPrefix(row);
      if (await this.store.recoverExpired(row, now)) recovered += 1;
    }
    return recovered;
  }

  private assertBatchLimit(limit: number): void {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_BATCH) {
      throw new Error('Media delivery batch limit is invalid');
    }
  }

  private async readMaster(master: ReturnType<typeof requireModerationMaster>) {
    try {
      const stored = await this.privateStorage.getPrivateObject(
        master.objectKey,
        Math.min(MAX_MASTER_BYTES, master.byteSize),
      );
      if (
        !stored ||
        stored.metadata.contentType !== 'image/jpeg' ||
        stored.metadata.contentLength !== master.byteSize ||
        createHash('sha256').update(stored.body).digest('hex') !== master.sha256
      ) {
        throw new Error('Private moderation master metadata mismatch');
      }
      return stored.body;
    } catch {
      throw new SocialMediaDeliveryWorkerError(
        'SOCIAL_MEDIA_DELIVERY_PRIVATE_STORAGE_UNAVAILABLE',
        'Private moderation master could not be read',
      );
    }
  }

  private async publishVariants(
    row: SocialMediaAssetRow,
    generated: Awaited<
      ReturnType<SocialMediaImageDerivativeGenerator['generate']>
    >,
  ): Promise<SocialMediaPublicDescriptor> {
    const variants: Partial<
      Record<SocialMediaVariantName, SocialMediaVariant>
    > = {};
    try {
      for (const variant of generated.variants) {
        const objectKey = buildManagedMediaVariantObjectKey({
          assetId: row.id,
          variantName: variant.name,
          contentHash: variant.contentHash,
        });
        const metadata = await this.delivery.putImmutableObject({
          objectKey,
          contentType: 'image/jpeg',
          body: variant.body,
          contentHash: variant.contentHash,
          cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
          createdAt: this.now(),
        });
        if (
          metadata.objectKey !== objectKey ||
          metadata.contentHash !== variant.contentHash ||
          metadata.contentLength !== variant.body.length
        ) {
          throw new Error('Delivery provider returned inconsistent metadata');
        }
        variants[variant.name] = {
          width: variant.width,
          height: variant.height,
          mimeType: 'image/jpeg',
          contentHash: variant.contentHash,
          url: this.delivery.buildPublicUrl(objectKey),
        };
      }
    } catch {
      throw new SocialMediaDeliveryWorkerError(
        'SOCIAL_MEDIA_DELIVERY_PROVIDER_UNAVAILABLE',
        'Immutable media delivery provider failed',
      );
    }
    return socialMediaPublicDescriptorSchema.parse({
      schemaVersion: SOCIAL_MEDIA_PUBLIC_DESCRIPTOR_VERSION,
      assetId: row.id,
      assetType: row.assetType,
      width: generated.width,
      height: generated.height,
      aspectRatio: generated.aspectRatio,
      placeholder: generated.placeholder,
      variants,
    });
  }

  private async deleteDeliveryPrefixIfUnowned(
    claimed: SocialMediaAssetRow,
    processingToken: string,
  ): Promise<void> {
    const current = await this.store.getOwnedById(claimed.userId, claimed.id);
    if (
      current?.state === 'approved' ||
      (current?.state === 'processing' &&
        current.processingToken !== processingToken)
    ) {
      return;
    }
    await this.deleteDeliveryPrefix(claimed);
  }

  private async deleteDeliveryPrefix(row: SocialMediaAssetRow): Promise<void> {
    try {
      await this.delivery.deleteImmutableObjectsByPrefix(
        buildManagedMediaAssetPrefix(row.id),
      );
    } catch {
      throw new SocialMediaDeliveryWorkerError(
        'SOCIAL_MEDIA_DELIVERY_PROVIDER_UNAVAILABLE',
        'Managed media delivery cleanup failed',
      );
    }
  }
}
