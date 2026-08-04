import { describe, expect, it, vi } from 'vitest';

import {
  runStagingManagedMediaExactOwnerCleanupEvidence,
  StagingManagedMediaCleanupEvidenceError,
  type StagingManagedMediaCleanupAdapter,
} from '../src/operations/staging-managed-media-cleanup-evidence.js';
import type { SocialMediaAssetRow } from '../src/schema/social-media-assets.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const cleanupAt = new Date('2026-08-04T06:00:00.000Z');

const deleted = {
  id: assetId,
  userId: ownerId,
  state: 'deleted',
  stateVersion: 7,
  normalizedAt: new Date('2026-08-04T05:00:00.000Z'),
  deliveryStartedAt: new Date('2026-08-04T05:10:00.000Z'),
  originCleanupAt: null,
  deliveryCleanupAt: null,
} as SocialMediaAssetRow;

const cleaned = {
  ...deleted,
  originCleanupAt: cleanupAt,
  deliveryCleanupAt: cleanupAt,
} as SocialMediaAssetRow;

const createAdapter = (): StagingManagedMediaCleanupAdapter => ({
  getOwnedAsset: vi.fn(async () => deleted),
  cleanupDeletedAsset: vi.fn(async () => cleaned),
});

describe('exact-owner managed-media cleanup evidence', () => {
  it('verifies cleanup and stable replay for one deleted asset', async () => {
    const adapter = createAdapter();

    await expect(
      runStagingManagedMediaExactOwnerCleanupEvidence({
        syntheticOwnerId: ownerId,
        assetId,
        adapter,
      }),
    ).resolves.toEqual({
      schemaVersion: 'smart-fitness.staging-managed-media-cleanup-evidence.v1',
      scenario: 'managed_media_exact_owner_cleanup',
      outcome: 'passed',
      deletedStateVerified: true,
      privateOriginCleanupVerified: true,
      deliveryCleanupVerified: true,
      replayVerified: true,
    });
    expect(adapter.getOwnedAsset).toHaveBeenCalledWith(ownerId, assetId);
    expect(adapter.cleanupDeletedAsset).toHaveBeenCalledTimes(2);
  });

  it('rejects a non-deleted asset before cleanup', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.getOwnedAsset).mockResolvedValue({
      ...deleted,
      state: 'approved',
    } as SocialMediaAssetRow);

    await expect(
      runStagingManagedMediaExactOwnerCleanupEvidence({
        syntheticOwnerId: ownerId,
        assetId,
        adapter,
      }),
    ).rejects.toEqual(
      new StagingManagedMediaCleanupEvidenceError('invalid_state'),
    );
    expect(adapter.cleanupDeletedAsset).not.toHaveBeenCalled();
  });

  it('rejects incomplete provider cleanup', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.cleanupDeletedAsset).mockResolvedValueOnce({
      ...cleaned,
      deliveryCleanupAt: null,
    } as SocialMediaAssetRow);

    await expect(
      runStagingManagedMediaExactOwnerCleanupEvidence({
        syntheticOwnerId: ownerId,
        assetId,
        adapter,
      }),
    ).rejects.toEqual(
      new StagingManagedMediaCleanupEvidenceError('cleanup_incomplete'),
    );
  });

  it('rejects cleanup replay drift', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.cleanupDeletedAsset)
      .mockResolvedValueOnce(cleaned)
      .mockResolvedValueOnce({
        ...cleaned,
        stateVersion: 8,
      } as SocialMediaAssetRow);

    await expect(
      runStagingManagedMediaExactOwnerCleanupEvidence({
        syntheticOwnerId: ownerId,
        assetId,
        adapter,
      }),
    ).rejects.toEqual(
      new StagingManagedMediaCleanupEvidenceError('replay_drift'),
    );
  });
});
