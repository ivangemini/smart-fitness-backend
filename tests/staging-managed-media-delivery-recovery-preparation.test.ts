import { describe, expect, it, vi } from 'vitest';

import {
  StagingManagedMediaDeliveryPreparationError,
  StagingManagedMediaDeliveryRecoveryPreparationService,
} from '../src/operations/staging-managed-media-delivery-recovery-preparation.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const processingToken = '33333333-3333-4333-8333-333333333333';
const now = new Date('2026-08-04T00:30:00.000Z');
const leaseMs = 30_000;

const readyRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: assetId,
    userId: ownerId,
    assetType: 'avatar',
    state: 'quarantined',
    stateVersion: 7,
    processingToken: null,
    processingLeaseExpiresAt: null,
    processingStartedAt: null,
    deliveryVersion: null,
    deliveryStartedAt: null,
    deliveryGeneratedAt: null,
    mediaModerationDecision: 'allow',
    manualReviewDecision: null,
    normalizedMasterObjectKey: `private/moderation/v1/${assetId}/master.jpg`,
    normalizedMediaType: 'image/jpeg',
    normalizedByteSize: 1_024,
    normalizedWidth: 512,
    normalizedHeight: 512,
    normalizedSha256: 'a'.repeat(64),
    publicDescriptor: null,
    ...overrides,
  }) as never;

const processingRow = (overrides: Record<string, unknown> = {}) =>
  readyRow({
    state: 'processing',
    stateVersion: 8,
    processingToken,
    processingLeaseExpiresAt: new Date(now.getTime() + leaseMs),
    processingStartedAt: now,
    deliveryVersion: 1,
    deliveryStartedAt: now,
    ...overrides,
  });

const createHarness = () => {
  const store = {
    getOwnedById: vi.fn(async () => readyRow()),
    claimOwned: vi.fn(async (input: Record<string, unknown>) =>
      processingRow({
        stateVersion: Number(input.expectedStateVersion) + 1,
        processingToken: input.processingToken,
        processingLeaseExpiresAt: input.leaseExpiresAt,
        processingStartedAt: input.now,
        deliveryStartedAt: input.now,
      }),
    ),
  };
  const service = new StagingManagedMediaDeliveryRecoveryPreparationService(
    store as never,
    {
      leaseMs,
      now: () => now,
      createProcessingToken: () => processingToken,
    },
  );
  return { store, service };
};

describe('StagingManagedMediaDeliveryRecoveryPreparationService', () => {
  it('claims one exact owner asset with a future bounded monotonic lease', async () => {
    const harness = createHarness();

    await expect(
      harness.service.prepareOwnedRecoveryLease(ownerId, assetId),
    ).resolves.toEqual({
      lease: {
        assetId,
        assetType: 'avatar',
        stateVersion: 8,
      },
      leaseExpiresAt: new Date(now.getTime() + leaseMs),
    });
    expect(harness.store.claimOwned).toHaveBeenCalledWith({
      assetId,
      userId: ownerId,
      expectedStateVersion: 7,
      processingToken,
      leaseExpiresAt: new Date(now.getTime() + leaseMs),
      now,
    });
    const claim = harness.store.claimOwned.mock.calls[0]?.[0];
    expect(
      (claim?.leaseExpiresAt as Date).getTime() -
        (claim?.now as Date).getTime(),
    ).toBe(leaseMs);
    expect((claim?.leaseExpiresAt as Date).getTime()).toBeGreaterThan(
      (claim?.now as Date).getTime(),
    );
  });

  it('replays an existing exact bounded processing lease without another claim', async () => {
    const harness = createHarness();
    const startedAt = new Date(now.getTime() - leaseMs - 1);
    const expiredLease = new Date(startedAt.getTime() + leaseMs);
    harness.store.getOwnedById.mockResolvedValueOnce(
      processingRow({
        processingStartedAt: startedAt,
        deliveryStartedAt: startedAt,
        processingLeaseExpiresAt: expiredLease,
      }),
    );

    await expect(
      harness.service.prepareOwnedRecoveryLease(ownerId, assetId),
    ).resolves.toEqual({
      lease: { assetId, assetType: 'avatar', stateVersion: 8 },
      leaseExpiresAt: expiredLease,
    });
    expect(harness.store.claimOwned).not.toHaveBeenCalled();
  });

  it('accepts the exact claim replay after a concurrent CAS winner', async () => {
    const harness = createHarness();
    harness.store.claimOwned.mockResolvedValueOnce(null as never);
    harness.store.getOwnedById
      .mockResolvedValueOnce(readyRow())
      .mockResolvedValueOnce(processingRow());

    await expect(
      harness.service.prepareOwnedRecoveryLease(ownerId, assetId),
    ).resolves.toMatchObject({
      lease: { assetId, stateVersion: 8 },
    });
    expect(harness.store.getOwnedById).toHaveBeenCalledTimes(2);
  });

  it('fails with a bounded not-found error for an owner-scoped miss', async () => {
    const harness = createHarness();
    harness.store.getOwnedById.mockResolvedValueOnce(null as never);

    await expect(
      harness.service.prepareOwnedRecoveryLease(ownerId, assetId),
    ).rejects.toMatchObject<
      Partial<StagingManagedMediaDeliveryPreparationError>
    >({
      code: 'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_ASSET_NOT_FOUND',
    });
    expect(harness.store.claimOwned).not.toHaveBeenCalled();
  });

  it.each([
    readyRow({ state: 'review_required' }),
    readyRow({ mediaModerationDecision: 'review_required' }),
    readyRow({ normalizedMasterObjectKey: null }),
    readyRow({ normalizedMediaType: 'image/png' }),
    readyRow({ publicDescriptor: { schemaVersion: 1 } }),
    readyRow({ deliveryGeneratedAt: now }),
    readyRow({ processingToken }),
    readyRow({ processingLeaseExpiresAt: now }),
  ])('rejects an asset without exact delivery prerequisites', async (row) => {
    const harness = createHarness();
    harness.store.getOwnedById.mockResolvedValueOnce(row);

    await expect(
      harness.service.prepareOwnedRecoveryLease(ownerId, assetId),
    ).rejects.toMatchObject<
      Partial<StagingManagedMediaDeliveryPreparationError>
    >({
      code: 'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_NOT_READY',
    });
    expect(harness.store.claimOwned).not.toHaveBeenCalled();
  });

  it.each([
    processingRow({ deliveryVersion: null }),
    processingRow({ deliveryStartedAt: new Date(now.getTime() + 1) }),
    processingRow({
      processingLeaseExpiresAt: new Date(now.getTime() + leaseMs - 1),
    }),
    processingRow({
      processingLeaseExpiresAt: new Date(now.getTime() + 15 * 60 * 1000 + 1),
    }),
  ])('rejects an invalid processing replay', async (row) => {
    const harness = createHarness();
    harness.store.getOwnedById.mockResolvedValueOnce(row);

    await expect(
      harness.service.prepareOwnedRecoveryLease(ownerId, assetId),
    ).rejects.toMatchObject<
      Partial<StagingManagedMediaDeliveryPreparationError>
    >({
      code: 'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_NOT_READY',
    });
  });

  it('rejects a stale CAS result that is not the exact next claim', async () => {
    const harness = createHarness();
    harness.store.claimOwned.mockResolvedValueOnce(null as never);
    harness.store.getOwnedById
      .mockResolvedValueOnce(readyRow())
      .mockResolvedValueOnce(processingRow({ stateVersion: 9 }));

    await expect(
      harness.service.prepareOwnedRecoveryLease(ownerId, assetId),
    ).rejects.toMatchObject<
      Partial<StagingManagedMediaDeliveryPreparationError>
    >({
      code: 'STAGING_MANAGED_MEDIA_DELIVERY_PREPARATION_STALE_RESULT',
    });
  });

  it.each([29_999, 15 * 60 * 1000 + 1])(
    'rejects an out-of-bounds lease duration %s',
    (candidateLeaseMs) => {
      const harness = createHarness();
      expect(
        () =>
          new StagingManagedMediaDeliveryRecoveryPreparationService(
            harness.store as never,
            { leaseMs: candidateLeaseMs },
          ),
      ).toThrow('outside bounded limits');
    },
  );
});
