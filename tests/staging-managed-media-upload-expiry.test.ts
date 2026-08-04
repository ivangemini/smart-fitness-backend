import { describe, expect, it, vi } from 'vitest';

import {
  expireStagingManagedMediaOwnedUpload,
  StagingManagedMediaUploadExpiryError,
  type StagingManagedMediaUploadExpiryStore,
} from '../src/operations/staging-managed-media-upload-expiry.js';
import type { SocialMediaAssetRow } from '../src/schema/social-media-assets.js';

const assetId = '11111111-1111-4111-8111-111111111111';
const ownerId = '22222222-2222-4222-8222-222222222222';
const now = new Date('2026-08-04T04:00:00.000Z');

const pending = {
  id: assetId,
  userId: ownerId,
  state: 'upload_pending',
  stateVersion: 4,
  stateReasonCode: null,
  uploadExpiresAt: new Date('2026-08-04T03:59:00.000Z'),
  quarantineObjectKey: `private/quarantine/v1/${ownerId}/${assetId}/source`,
} as SocialMediaAssetRow;

const expired = {
  ...pending,
  state: 'failed',
  stateVersion: 5,
  stateReasonCode: 'upload_expired',
} as SocialMediaAssetRow;

const createStore = (): StagingManagedMediaUploadExpiryStore => ({
  getOwnedById: vi.fn(async () => pending),
  markUploadFailed: vi.fn(async () => expired),
});

const run = (
  store = createStore(),
  deletePrivateObject = vi.fn(async () => undefined),
) =>
  expireStagingManagedMediaOwnedUpload({
    syntheticOwnerId: ownerId,
    assetId,
    store,
    storage: { deletePrivateObject },
    now: () => now,
  });

describe('exact-owner managed-media upload expiry', () => {
  it('deletes the exact private object before the terminal CAS', async () => {
    const calls: string[] = [];
    const store = createStore();
    vi.mocked(store.markUploadFailed).mockImplementation(async () => {
      calls.push('cas');
      return expired;
    });
    const deletePrivateObject = vi.fn(async () => {
      calls.push('delete');
    });

    await expect(run(store, deletePrivateObject)).resolves.toMatchObject({
      outcome: 'passed',
      objectDeletionVerified: true,
      terminalStateVerified: true,
      replayVerified: true,
    });
    expect(calls).toEqual(['delete', 'cas']);
    expect(deletePrivateObject).toHaveBeenCalledWith(
      pending.quarantineObjectKey,
    );
    expect(store.markUploadFailed).toHaveBeenCalledWith({
      assetId,
      userId: ownerId,
      expectedStateVersion: 4,
      reasonCode: 'upload_expired',
      now,
    });
  });

  it('returns stable replay without deleting again', async () => {
    const store = createStore();
    vi.mocked(store.getOwnedById).mockResolvedValue(expired);
    const deletePrivateObject = vi.fn(async () => undefined);

    await expect(run(store, deletePrivateObject)).resolves.toMatchObject({
      outcome: 'passed',
      replayVerified: true,
    });
    expect(deletePrivateObject).not.toHaveBeenCalled();
    expect(store.markUploadFailed).not.toHaveBeenCalled();
  });

  it('accepts a concurrent exact expired replay after CAS loss', async () => {
    const store = createStore();
    vi.mocked(store.getOwnedById)
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(expired);
    vi.mocked(store.markUploadFailed).mockResolvedValue(null);

    await expect(run(store)).resolves.toMatchObject({ outcome: 'passed' });
    expect(store.getOwnedById).toHaveBeenCalledTimes(2);
  });

  it('fails before CAS when private deletion fails', async () => {
    const store = createStore();
    const deletePrivateObject = vi.fn(async () => {
      throw new Error('storage unavailable');
    });

    await expect(run(store, deletePrivateObject)).rejects.toMatchObject({
      code: 'storage_unavailable',
    });
    expect(store.markUploadFailed).not.toHaveBeenCalled();
  });

  it('rejects a future upload deadline', async () => {
    const store = createStore();
    vi.mocked(store.getOwnedById).mockResolvedValue({
      ...pending,
      uploadExpiresAt: new Date('2026-08-04T04:01:00.000Z'),
    } as SocialMediaAssetRow);

    await expect(run(store)).rejects.toEqual(
      new StagingManagedMediaUploadExpiryError('not_expired'),
    );
    expect(store.markUploadFailed).not.toHaveBeenCalled();
  });
});
