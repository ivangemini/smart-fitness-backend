import { describe, expect, it, vi } from 'vitest';

import {
  SocialMediaDeliveryRecoveryError,
  SocialMediaDeliveryRecoveryService,
} from '../src/services/social-media-delivery/social-media-delivery-recovery-service.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const now = new Date('2026-08-03T22:30:00.000Z');
const prefix = `public/social-media/v1/${assetId}/`;

const processingRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: assetId,
    userId: ownerId,
    state: 'processing',
    stateReasonCode: null,
    stateVersion: 7,
    processingToken: 'processing-token',
    processingLeaseExpiresAt: new Date(now.getTime() - 1),
    mediaModerationDecision: 'allow',
    manualReviewDecision: null,
    publicDescriptor: null,
    ...overrides,
  }) as never;

const recoveredRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: assetId,
    userId: ownerId,
    state: 'quarantined',
    stateReasonCode: 'worker_lease_expired',
    stateVersion: 8,
    processingToken: null,
    processingLeaseExpiresAt: null,
    mediaModerationDecision: 'allow',
    manualReviewDecision: null,
    publicDescriptor: null,
    ...overrides,
  }) as never;

const createHarness = () => {
  const store = {
    getOwnedById: vi.fn(async () => processingRow()),
    recoverExpired: vi.fn(async () => recoveredRow()),
  };
  const delivery = {
    deleteImmutableObjectsByPrefix: vi.fn(async () => 4),
  };
  const service = new SocialMediaDeliveryRecoveryService(
    store,
    delivery as never,
    {
      now: () => now,
    },
  );
  return { store, delivery, service };
};

describe('SocialMediaDeliveryRecoveryService', () => {
  it('deletes the exact immutable prefix before the existing recovery CAS', async () => {
    const harness = createHarness();
    const processing = processingRow();
    const recovered = recoveredRow();
    harness.store.getOwnedById.mockResolvedValueOnce(processing);
    harness.store.recoverExpired.mockResolvedValueOnce(recovered);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toBe(recovered);
    expect(
      harness.delivery.deleteImmutableObjectsByPrefix,
    ).toHaveBeenCalledWith(prefix);
    expect(harness.store.recoverExpired).toHaveBeenCalledWith(processing, now);
  });

  it('returns an already recovered row without deleting the prefix again', async () => {
    const harness = createHarness();
    const recovered = recoveredRow();
    harness.store.getOwnedById.mockResolvedValueOnce(recovered);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toBe(recovered);
    expect(
      harness.delivery.deleteImmutableObjectsByPrefix,
    ).not.toHaveBeenCalled();
    expect(harness.store.recoverExpired).not.toHaveBeenCalled();
  });

  it('accepts an exact recovered replay after a concurrent CAS winner', async () => {
    const harness = createHarness();
    const processing = processingRow();
    const recovered = recoveredRow();
    harness.store.getOwnedById
      .mockResolvedValueOnce(processing)
      .mockResolvedValueOnce(recovered);
    harness.store.recoverExpired.mockResolvedValueOnce(null as never);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toBe(recovered);
    expect(harness.store.getOwnedById).toHaveBeenCalledTimes(2);
  });

  it('fails with a bounded not-found error for an owner-scoped miss', async () => {
    const harness = createHarness();
    harness.store.getOwnedById.mockResolvedValueOnce(null as never);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).rejects.toMatchObject<Partial<SocialMediaDeliveryRecoveryError>>({
      code: 'SOCIAL_MEDIA_DELIVERY_RECOVERY_ASSET_NOT_FOUND',
    });
    expect(
      harness.delivery.deleteImmutableObjectsByPrefix,
    ).not.toHaveBeenCalled();
  });

  it.each([
    processingRow({ state: 'quarantined' }),
    processingRow({ processingToken: null }),
    processingRow({ processingLeaseExpiresAt: null }),
    processingRow({
      processingLeaseExpiresAt: new Date(now.getTime() + 1),
    }),
    processingRow({ publicDescriptor: { schemaVersion: 1 } }),
    processingRow({ mediaModerationDecision: 'review_required' }),
  ])(
    'rejects a row that is not exact expired delivery processing',
    async (row) => {
      const harness = createHarness();
      harness.store.getOwnedById.mockResolvedValueOnce(row);

      await expect(
        harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
      ).rejects.toMatchObject<Partial<SocialMediaDeliveryRecoveryError>>({
        code: 'SOCIAL_MEDIA_DELIVERY_RECOVERY_NOT_READY',
      });
      expect(
        harness.delivery.deleteImmutableObjectsByPrefix,
      ).not.toHaveBeenCalled();
    },
  );

  it('accepts an approved manual-review decision', async () => {
    const harness = createHarness();
    const processing = processingRow({
      mediaModerationDecision: 'review_required',
      manualReviewDecision: 'allow',
    });
    harness.store.getOwnedById.mockResolvedValueOnce(processing);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toMatchObject({ state: 'quarantined' });
  });

  it('fails before the recovery CAS when immutable cleanup fails', async () => {
    const harness = createHarness();
    harness.delivery.deleteImmutableObjectsByPrefix.mockRejectedValueOnce(
      new Error(`secret=${'x'.repeat(64)}`),
    );

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).rejects.toMatchObject<Partial<SocialMediaDeliveryRecoveryError>>({
      code: 'SOCIAL_MEDIA_DELIVERY_RECOVERY_PROVIDER_UNAVAILABLE',
    });
    expect(harness.store.recoverExpired).not.toHaveBeenCalled();
  });

  it('rejects a stale CAS race that did not produce the exact recovered replay', async () => {
    const harness = createHarness();
    harness.store.getOwnedById
      .mockResolvedValueOnce(processingRow())
      .mockResolvedValueOnce(
        recoveredRow({ stateVersion: 9, stateReasonCode: null }),
      );
    harness.store.recoverExpired.mockResolvedValueOnce(null as never);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).rejects.toMatchObject<Partial<SocialMediaDeliveryRecoveryError>>({
      code: 'SOCIAL_MEDIA_DELIVERY_RECOVERY_STALE_RESULT',
    });
  });
});
