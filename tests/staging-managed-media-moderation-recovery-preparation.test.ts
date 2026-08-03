import { describe, expect, it, vi } from 'vitest';

import {
  StagingManagedMediaModerationPreparationError,
  StagingManagedMediaModerationRecoveryPreparationService,
} from '../src/operations/staging-managed-media-moderation-recovery-preparation.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const now = new Date('2026-08-03T21:00:00.000Z');
const processingToken = '33333333-3333-4333-8333-333333333333';

const quarantinedRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: assetId,
    userId: ownerId,
    assetType: 'avatar',
    state: 'quarantined',
    stateVersion: 4,
    quarantineObjectKey: `users/${ownerId}/avatars/${assetId}`,
    validatedMediaType: 'image/png',
    validatedByteSize: 128,
    sourceSha256: 'a'.repeat(64),
    mediaModerationDecision: null,
    processingToken: null,
    processingLeaseExpiresAt: null,
    ...overrides,
  }) as never;

const processingRow = (overrides: Record<string, unknown> = {}) =>
  quarantinedRow({
    state: 'processing',
    stateVersion: 5,
    processingToken,
    processingLeaseExpiresAt: new Date(now.getTime() - 1),
    ...overrides,
  });

const createHarness = () => {
  const store = {
    getOwnedById: vi.fn(async () => quarantinedRow()),
    claimOwned: vi.fn(async () => processingRow()),
  };
  const createProcessingToken = vi.fn(() => processingToken);
  const service = new StagingManagedMediaModerationRecoveryPreparationService(
    store,
    {
      leaseMs: 30_000,
      now: () => now,
      createProcessingToken,
    },
  );
  return { store, service, createProcessingToken };
};

describe('staging managed-media moderation recovery preparation', () => {
  it('claims one exact-owner asset with an already expired bounded lease', async () => {
    const harness = createHarness();
    const existing = quarantinedRow();
    const claimed = processingRow();
    harness.store.getOwnedById.mockResolvedValueOnce(existing);
    harness.store.claimOwned.mockResolvedValueOnce(claimed);

    await expect(
      harness.service.prepareExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toEqual({
      assetId,
      assetType: 'avatar',
      stateVersion: 5,
    });
    expect(harness.store.getOwnedById).toHaveBeenCalledWith(ownerId, assetId);
    expect(harness.store.claimOwned).toHaveBeenCalledWith({
      assetId,
      userId: ownerId,
      expectedStateVersion: 4,
      processingToken,
      leaseExpiresAt: new Date(now.getTime() - 1),
      now: new Date(now.getTime() - 30_001),
    });
    expect(harness.createProcessingToken).toHaveBeenCalledTimes(1);
  });

  it('returns an already expired exact processing lease without another claim', async () => {
    const harness = createHarness();
    harness.store.getOwnedById.mockResolvedValueOnce(processingRow());

    await expect(
      harness.service.prepareExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toEqual({
      assetId,
      assetType: 'avatar',
      stateVersion: 5,
    });
    expect(harness.store.claimOwned).not.toHaveBeenCalled();
    expect(harness.createProcessingToken).not.toHaveBeenCalled();
  });

  it('accepts an exact concurrent claim replay after a lost CAS', async () => {
    const harness = createHarness();
    harness.store.getOwnedById
      .mockResolvedValueOnce(quarantinedRow())
      .mockResolvedValueOnce(processingRow());
    harness.store.claimOwned.mockResolvedValueOnce(null as never);

    await expect(
      harness.service.prepareExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toMatchObject({ assetId, stateVersion: 5 });
    expect(harness.store.getOwnedById).toHaveBeenCalledTimes(2);
  });

  it('fails with a bounded not-found error for an owner-scoped miss', async () => {
    const harness = createHarness();
    harness.store.getOwnedById.mockResolvedValueOnce(null as never);

    await expect(
      harness.service.prepareExpiredOwnedAsset(ownerId, assetId),
    ).rejects.toMatchObject<
      Partial<StagingManagedMediaModerationPreparationError>
    >({
      code: 'STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_ASSET_NOT_FOUND',
    });
    expect(harness.store.claimOwned).not.toHaveBeenCalled();
  });

  it.each([
    quarantinedRow({ state: 'processing', processingToken: null }),
    quarantinedRow({ state: 'review_required' }),
    quarantinedRow({ mediaModerationDecision: 'review_required' }),
    quarantinedRow({ quarantineObjectKey: null }),
    quarantinedRow({ validatedMediaType: null }),
    quarantinedRow({ validatedByteSize: null }),
    quarantinedRow({ sourceSha256: null }),
  ])('rejects an asset that is not exact recoverable source state', async (row) => {
    const harness = createHarness();
    harness.store.getOwnedById.mockResolvedValueOnce(row);

    await expect(
      harness.service.prepareExpiredOwnedAsset(ownerId, assetId),
    ).rejects.toMatchObject<
      Partial<StagingManagedMediaModerationPreparationError>
    >({
      code: 'STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_NOT_READY',
    });
    expect(harness.store.claimOwned).not.toHaveBeenCalled();
  });

  it('rejects a stale claim result that is not the exact next expired state', async () => {
    const harness = createHarness();
    harness.store.getOwnedById
      .mockResolvedValueOnce(quarantinedRow())
      .mockResolvedValueOnce(
        processingRow({ stateVersion: 6, processingLeaseExpiresAt: now }),
      );
    harness.store.claimOwned.mockResolvedValueOnce(null as never);

    await expect(
      harness.service.prepareExpiredOwnedAsset(ownerId, assetId),
    ).rejects.toMatchObject<
      Partial<StagingManagedMediaModerationPreparationError>
    >({
      code: 'STAGING_MANAGED_MEDIA_MODERATION_PREPARATION_STALE_RESULT',
    });
  });

  it.each([29_999, 900_001])('rejects lease duration %s outside bounds', (leaseMs) => {
    expect(
      () =>
        new StagingManagedMediaModerationRecoveryPreparationService(
          {
            getOwnedById: vi.fn(),
            claimOwned: vi.fn(),
          },
          { leaseMs },
        ),
    ).toThrow('outside bounded limits');
  });
});
