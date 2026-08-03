import { describe, expect, it, vi } from 'vitest';

import {
  SocialMediaModerationRecoveryError,
  SocialMediaModerationRecoveryService,
} from '../src/services/social-media-moderation/social-media-moderation-recovery-service.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const now = new Date('2026-08-03T20:00:00.000Z');

const processingRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: assetId,
    userId: ownerId,
    state: 'processing',
    stateReasonCode: null,
    stateVersion: 7,
    processingToken: 'processing-token',
    processingLeaseExpiresAt: new Date(now.getTime() - 1),
    mediaModerationDecision: null,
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
    mediaModerationDecision: null,
    ...overrides,
  }) as never;

const createHarness = () => {
  const store = {
    getOwnedById: vi.fn(async () => processingRow()),
    recoverExpired: vi.fn(async () => recoveredRow()),
  };
  const service = new SocialMediaModerationRecoveryService(store, {
    now: () => now,
  });
  return { store, service };
};

describe('SocialMediaModerationRecoveryService', () => {
  it('recovers one exact-owner expired processing lease through existing CAS', async () => {
    const harness = createHarness();
    const processing = processingRow();
    const recovered = recoveredRow();
    harness.store.getOwnedById.mockResolvedValueOnce(processing);
    harness.store.recoverExpired.mockResolvedValueOnce(recovered);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toBe(recovered);
    expect(harness.store.getOwnedById).toHaveBeenCalledWith(ownerId, assetId);
    expect(harness.store.recoverExpired).toHaveBeenCalledWith(processing, now);
  });

  it('returns an already recovered owner row without another CAS write', async () => {
    const harness = createHarness();
    const recovered = recoveredRow();
    harness.store.getOwnedById.mockResolvedValueOnce(recovered);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toBe(recovered);
    expect(harness.store.recoverExpired).not.toHaveBeenCalled();
  });

  it('accepts an exact state-version replay after a concurrent CAS winner', async () => {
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

  it('fails with a bounded not-found error for owner-scoped misses', async () => {
    const harness = createHarness();
    harness.store.getOwnedById.mockResolvedValueOnce(null as never);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).rejects.toMatchObject<Partial<SocialMediaModerationRecoveryError>>({
      code: 'SOCIAL_MEDIA_MODERATION_RECOVERY_ASSET_NOT_FOUND',
    });
    expect(harness.store.recoverExpired).not.toHaveBeenCalled();
  });

  it.each([
    processingRow({ state: 'quarantined' }),
    processingRow({ processingToken: null }),
    processingRow({ processingLeaseExpiresAt: null }),
    processingRow({
      processingLeaseExpiresAt: new Date(now.getTime() + 1),
    }),
  ])('rejects a lease that is not exactly expired processing', async (row) => {
    const harness = createHarness();
    harness.store.getOwnedById.mockResolvedValueOnce(row);

    await expect(
      harness.service.recoverExpiredOwnedAsset(ownerId, assetId),
    ).rejects.toMatchObject<Partial<SocialMediaModerationRecoveryError>>({
      code: 'SOCIAL_MEDIA_MODERATION_RECOVERY_NOT_READY',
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
    ).rejects.toMatchObject<Partial<SocialMediaModerationRecoveryError>>({
      code: 'SOCIAL_MEDIA_MODERATION_RECOVERY_STALE_RESULT',
    });
  });
});
