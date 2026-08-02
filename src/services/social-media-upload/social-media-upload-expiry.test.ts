import { describe, expect, it, vi } from 'vitest';

import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type { SocialMediaImageValidator } from '../../modules/social-media/image-validator.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import type { SocialMediaCleanupService } from '../social-media-cleanup/index.js';
import {
  SocialMediaUploadService,
  type SocialMediaUploadStore,
} from './social-media-upload-service.js';

const expiredRow = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: '22222222-2222-4222-8222-222222222222',
  state: 'upload_pending',
  stateVersion: 4,
  quarantineObjectKey:
    'private/quarantine/v1/22222222-2222-4222-8222-222222222222/11111111-1111-4111-8111-111111111111/source',
} as SocialMediaAssetRow;

describe('SocialMediaUploadService stale expiry retry', () => {
  it('does not commit upload_expired until private deletion succeeds', async () => {
    const now = new Date('2026-08-02T17:30:00.000Z');
    let privateObjectDeleted = false;
    let failDeletion = true;
    const deletePrivateObject = vi.fn(async () => {
      if (failDeletion) throw new Error('private storage unavailable');
      privateObjectDeleted = true;
    });
    const markUploadFailed = vi.fn(async () => {
      expect(privateObjectDeleted).toBe(true);
      return { ...expiredRow, state: 'failed' } as SocialMediaAssetRow;
    });
    const store = {
      listExpiredPendingUploads: vi.fn(async () => [expiredRow]),
      markUploadFailed,
    } as unknown as SocialMediaUploadStore;
    const storage = {
      deletePrivateObject,
    } as unknown as PrivateObjectStorageProvider;
    const service = new SocialMediaUploadService(
      store,
      storage,
      {} as SocialMediaImageValidator,
      false,
      {} as SocialMediaCleanupService,
      () => now,
    );

    await expect(service.expireStaleUploads(1)).resolves.toBe(0);
    expect(markUploadFailed).not.toHaveBeenCalled();

    failDeletion = false;
    await expect(service.expireStaleUploads(1)).resolves.toBe(1);
    expect(deletePrivateObject).toHaveBeenCalledTimes(2);
    expect(markUploadFailed).toHaveBeenCalledWith({
      assetId: expiredRow.id,
      userId: expiredRow.userId,
      expectedStateVersion: expiredRow.stateVersion,
      reasonCode: 'upload_expired',
      now,
    });
  });
});
