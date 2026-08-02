import { randomUUID } from 'node:crypto';

import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import { buildManagedMediaAssetPrefix } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type { SocialMediaCleanupOperationRepository } from '../../repositories/social-media-cleanup-operation-repository.js';
import type { SocialMediaCleanupRepository } from '../../repositories/social-media-cleanup-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import type { SocialMediaCleanupOperationRow } from '../../schema/social-media-cleanup-operations.js';

const MAX_CLEANUP_BATCH = 100;
const DEFAULT_CLEANUP_LEASE_MS = 60_000;

export const SOCIAL_MEDIA_CLEANUP_ERROR_CODES = [
  'SOCIAL_MEDIA_CLEANUP_PRIVATE_STORAGE_UNAVAILABLE',
  'SOCIAL_MEDIA_CLEANUP_DELIVERY_UNAVAILABLE',
  'SOCIAL_MEDIA_CLEANUP_STALE_STATE',
  'SOCIAL_MEDIA_CLEANUP_LEGAL_HOLD_ACTIVE',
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
  | 'getById'
  | 'expireRetentionState'
  | 'markAllOwnedDeletedForAccount'
  | 'markOriginCleanup'
  | 'markOriginCleanupIfCurrent'
  | 'markDeliveryCleanup'
  | 'markDeliveryCleanupIfCurrent'
  | 'listTerminalCleanupCandidates'
>;

export type SocialMediaCleanupOperationStore = Pick<
  SocialMediaCleanupOperationRepository,
  | 'hasActiveLegalHold'
  | 'hasActiveLegalHoldForOwner'
  | 'claimNextDue'
  | 'completeClaim'
  | 'releaseClaim'
  | 'hasIncompleteSiblingOperations'
  | 'purgeTombstoneClaim'
>;

export type SocialMediaCleanupOptions = {
  now?: () => Date;
  leaseMs?: number;
};

export class SocialMediaCleanupService {
  private readonly now: () => Date;
  private readonly leaseMs: number;

  constructor(
    private readonly store: SocialMediaCleanupStore,
    private readonly operations: SocialMediaCleanupOperationStore,
    private readonly privateStorage?: PrivateObjectStorageProvider,
    private readonly delivery?: ManagedMediaDeliveryProvider,
    options: SocialMediaCleanupOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
    this.leaseMs = options.leaseMs ?? DEFAULT_CLEANUP_LEASE_MS;
    if (!Number.isInteger(this.leaseMs) || this.leaseMs < 1_000) {
      throw new Error('Media cleanup lease is invalid');
    }
  }

  async cleanupApprovedOrigin(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow> {
    const row = await this.requireOwned(userId, assetId);
    await this.requireNoActiveLegalHold(row.id);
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
    await this.requireNoActiveLegalHold(row.id);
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
    const now = this.now();
    if (await this.operations.hasActiveLegalHoldForOwner(userId, now)) {
      throw new SocialMediaCleanupError(
        'SOCIAL_MEDIA_CLEANUP_LEGAL_HOLD_ACTIVE',
        'Account media is retained by an active legal hold',
      );
    }
    const rows = await this.store.markAllOwnedDeletedForAccount(userId, now);
    for (const row of rows) {
      await this.deletePrivateOrigins(row);
      await this.deleteDeliveryPrefixIfStarted(row);
      const cleanupAt = this.now();
      if (row.normalizedAt && !row.originCleanupAt) {
        await this.store.markOriginCleanup(userId, row.id, cleanupAt);
      }
      if (row.deliveryStartedAt && !row.deliveryCleanupAt) {
        await this.store.markDeliveryCleanup(userId, row.id, cleanupAt);
      }
    }
  }

  async cleanupTerminalBatch(limit = 25): Promise<number> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CLEANUP_BATCH) {
      throw new Error('Media cleanup batch limit is invalid');
    }
    let cleaned = 0;
    for (let index = 0; index < limit; index += 1) {
      const now = this.now();
      const operation = await this.operations.claimNextDue(
        randomUUID(),
        now,
        new Date(now.getTime() + this.leaseMs),
      );
      if (!operation) break;
      if (await this.processClaim(operation)) cleaned += 1;
    }
    return cleaned;
  }

  private async processClaim(
    operation: SocialMediaCleanupOperationRow,
  ): Promise<boolean> {
    const claimToken = operation.claimToken;
    if (!claimToken) return false;
    const now = this.now();
    if (await this.operations.hasActiveLegalHold(operation.assetId, now)) {
      await this.operations.releaseClaim({
        operation,
        claimToken,
        eventType: 'blocked_by_legal_hold',
        errorCode: 'LEGAL_HOLD_ACTIVE',
        now,
      });
      return false;
    }
    const asset = await this.store.getById(operation.assetId);
    if (!asset || asset.stateVersion !== operation.expectedStateVersion) {
      await this.releaseStaleClaim(operation, claimToken);
      return false;
    }

    try {
      if (operation.target === 'private_origins') {
        return await this.processPrivateOrigins(operation, claimToken, asset);
      }
      if (operation.target === 'delivery_derivatives') {
        return await this.processDeliveryDerivatives(
          operation,
          claimToken,
          asset,
        );
      }
      return await this.processMetadataTombstone(
        operation,
        claimToken,
        asset,
      );
    } catch (error) {
      const code =
        error instanceof SocialMediaCleanupError
          ? error.code.replace('SOCIAL_MEDIA_CLEANUP_', '')
          : 'UNEXPECTED_FAILURE';
      await this.operations.releaseClaim({
        operation,
        claimToken,
        eventType: 'failed',
        errorCode: code,
        now: this.now(),
      });
      throw error;
    }
  }

  private async processPrivateOrigins(
    operation: SocialMediaCleanupOperationRow,
    claimToken: string,
    asset: SocialMediaAssetRow,
  ): Promise<boolean> {
    if (asset.state === 'upload_pending' || asset.state === 'review_required') {
      const expired = await this.store.expireRetentionState(
        asset.id,
        asset.stateVersion,
        this.now(),
      );
      if (!expired) await this.releaseStaleClaim(operation, claimToken);
      return false;
    }
    if (asset.originCleanupAt || !this.hasPrivateOrigins(asset)) {
      return this.operations.completeClaim(
        operation,
        claimToken,
        this.now(),
      );
    }
    await this.deletePrivateOrigins(asset);
    if (asset.normalizedAt) {
      const marked = await this.store.markOriginCleanupIfCurrent(
        asset.id,
        asset.stateVersion,
        this.now(),
      );
      if (!marked) {
        await this.releaseStaleClaim(operation, claimToken);
        return false;
      }
    }
    return this.operations.completeClaim(operation, claimToken, this.now());
  }

  private async processDeliveryDerivatives(
    operation: SocialMediaCleanupOperationRow,
    claimToken: string,
    asset: SocialMediaAssetRow,
  ): Promise<boolean> {
    if (asset.state !== 'deleted' || !asset.deliveryStartedAt) {
      await this.releaseStaleClaim(operation, claimToken);
      return false;
    }
    if (asset.deliveryCleanupAt) {
      return this.operations.completeClaim(
        operation,
        claimToken,
        this.now(),
      );
    }
    await this.deleteDeliveryPrefixIfStarted(asset);
    const marked = await this.store.markDeliveryCleanupIfCurrent(
      asset.id,
      asset.stateVersion,
      this.now(),
    );
    if (!marked) {
      await this.releaseStaleClaim(operation, claimToken);
      return false;
    }
    return this.operations.completeClaim(operation, claimToken, this.now());
  }

  private async processMetadataTombstone(
    operation: SocialMediaCleanupOperationRow,
    claimToken: string,
    asset: SocialMediaAssetRow,
  ): Promise<boolean> {
    if (asset.state !== 'deleted') {
      await this.releaseStaleClaim(operation, claimToken);
      return false;
    }
    if (await this.operations.hasIncompleteSiblingOperations(asset.id)) {
      await this.operations.releaseClaim({
        operation,
        claimToken,
        eventType: 'failed',
        errorCode: 'DEPENDENCY_PENDING',
        now: this.now(),
      });
      return false;
    }
    const purged = await this.operations.purgeTombstoneClaim(
      operation,
      claimToken,
      this.now(),
    );
    if (!purged) await this.releaseStaleClaim(operation, claimToken);
    return purged;
  }

  private async releaseStaleClaim(
    operation: SocialMediaCleanupOperationRow,
    claimToken: string,
  ): Promise<void> {
    await this.operations.releaseClaim({
      operation,
      claimToken,
      eventType: 'stale_state',
      errorCode: 'STALE_STATE',
      now: this.now(),
    });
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

  private async requireNoActiveLegalHold(assetId: string): Promise<void> {
    if (await this.operations.hasActiveLegalHold(assetId, this.now())) {
      throw new SocialMediaCleanupError(
        'SOCIAL_MEDIA_CLEANUP_LEGAL_HOLD_ACTIVE',
        'Media asset is retained by an active legal hold',
      );
    }
  }

  private hasPrivateOrigins(row: SocialMediaAssetRow): boolean {
    return Boolean(row.quarantineObjectKey || row.normalizedMasterObjectKey);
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
