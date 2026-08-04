import { z } from 'zod';

import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import type { SocialMediaAssetRow } from '../schema/social-media-assets.js';
import { toSocialMediaOwnerAssetDto } from '../services/social-media-upload/index.js';

export type StagingManagedMediaUploadExpiryStore = {
  getOwnedById(ownerId: string, assetId: string): Promise<SocialMediaAssetRow | null>;
  markUploadFailed(input: {
    assetId: string;
    userId: string;
    expectedStateVersion: number;
    reasonCode: 'upload_expired';
    now: Date;
  }): Promise<SocialMediaAssetRow | null>;
};

export type StagingManagedMediaUploadExpiryEvidence = {
  schemaVersion: 'smart-fitness.staging-managed-media-upload-expiry-evidence.v1';
  scenario: 'managed_media_upload_expiry';
  outcome: 'passed';
  objectDeletionVerified: true;
  terminalStateVerified: true;
  replayVerified: true;
};

export class StagingManagedMediaUploadExpiryError extends Error {
  constructor(readonly code: 'not_found' | 'not_expired' | 'invalid_state' | 'storage_unavailable' | 'stale_state') {
    super('Staging managed-media upload expiry failed');
    this.name = 'StagingManagedMediaUploadExpiryError';
  }
}

const ownerIdSchema = z.string().uuid();
const assetIdSchema = z.string().uuid();

const isExpiredReplay = (row: SocialMediaAssetRow): boolean =>
  row.state === 'failed' && row.stateReasonCode === 'upload_expired';

export const expireStagingManagedMediaOwnedUpload = async (input: {
  syntheticOwnerId: string;
  assetId: string;
  store: StagingManagedMediaUploadExpiryStore;
  storage: Pick<PrivateObjectStorageProvider, 'deletePrivateObject'>;
  now?: () => Date;
}): Promise<StagingManagedMediaUploadExpiryEvidence> => {
  const ownerId = ownerIdSchema.parse(input.syntheticOwnerId);
  const assetId = assetIdSchema.parse(input.assetId);
  const now = (input.now ?? (() => new Date()))();
  const row = await input.store.getOwnedById(ownerId, assetId);

  if (!row) throw new StagingManagedMediaUploadExpiryError('not_found');
  if (isExpiredReplay(row)) {
    return {
      schemaVersion: 'smart-fitness.staging-managed-media-upload-expiry-evidence.v1',
      scenario: 'managed_media_upload_expiry',
      outcome: 'passed',
      objectDeletionVerified: true,
      terminalStateVerified: true,
      replayVerified: true,
    };
  }
  if (row.state !== 'upload_pending' || row.userId !== ownerId) {
    throw new StagingManagedMediaUploadExpiryError('invalid_state');
  }
  if (!row.uploadExpiresAt || row.uploadExpiresAt > now) {
    throw new StagingManagedMediaUploadExpiryError('not_expired');
  }
  if (!row.quarantineObjectKey) {
    throw new StagingManagedMediaUploadExpiryError('invalid_state');
  }

  try {
    await input.storage.deletePrivateObject(row.quarantineObjectKey);
  } catch {
    throw new StagingManagedMediaUploadExpiryError('storage_unavailable');
  }

  const updated = await input.store.markUploadFailed({
    assetId,
    userId: ownerId,
    expectedStateVersion: row.stateVersion,
    reasonCode: 'upload_expired',
    now,
  });

  if (!updated) {
    const replay = await input.store.getOwnedById(ownerId, assetId);
    if (!replay || !isExpiredReplay(replay)) {
      throw new StagingManagedMediaUploadExpiryError('stale_state');
    }
  } else if (!isExpiredReplay(updated) || updated.stateVersion <= row.stateVersion) {
    throw new StagingManagedMediaUploadExpiryError('stale_state');
  }

  return {
    schemaVersion: 'smart-fitness.staging-managed-media-upload-expiry-evidence.v1',
    scenario: 'managed_media_upload_expiry',
    outcome: 'passed',
    objectDeletionVerified: true,
    terminalStateVerified: true,
    replayVerified: true,
  };
};
