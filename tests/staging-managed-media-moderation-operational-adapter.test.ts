import { describe, expect, it, vi } from 'vitest';

import {
  createStagingManagedMediaModerationOperationalAdapter,
  type StagingManagedMediaModerationOperationalDependencies,
} from '../src/operations/staging-managed-media-moderation-operational-adapter.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const otherOwnerId = '22222222-2222-4222-8222-222222222222';
const assetId = '33333333-3333-4333-8333-333333333333';
const leaseExpiresAt = new Date('2026-08-03T21:00:30.000Z');

const createHarness = () => {
  const processedRow = { id: assetId, state: 'quarantined' } as never;
  const recoveredRow = {
    id: assetId,
    state: 'quarantined',
    stateReasonCode: 'worker_lease_expired',
  } as never;
  const prepared = {
    lease: {
      assetId,
      assetType: 'avatar' as const,
      stateVersion: 3,
    },
    leaseExpiresAt,
  };
  const readRow = { id: assetId, state: 'review_required' } as never;
  const worker = {
    processOwnedAsset: vi.fn(async () => processedRow),
  };
  const preparation = {
    prepareOwnedRecoveryLease: vi.fn(async () => prepared),
  };
  const recovery = {
    recoverExpiredOwnedAsset: vi.fn(async () => recoveredRow),
  };
  const repository = {
    getOwnedById: vi.fn(async () => readRow),
  };
  const dependencies: StagingManagedMediaModerationOperationalDependencies = {
    createRepository: vi.fn(() => repository),
    toOwnerAssetDto: vi.fn((row) => ({ dtoFor: row })),
  };
  const verifyCapabilitiesDisabled = vi.fn(async () => true);
  const adapter = createStagingManagedMediaModerationOperationalAdapter(
    {
      executionMode: 'staging_pre_enablement',
      db: { kind: 'db' } as never,
      syntheticOwnerId: ownerId,
      worker,
      preparation,
      recovery,
      verifyCapabilitiesDisabled,
    },
    dependencies,
  );
  return {
    adapter,
    worker,
    preparation,
    recovery,
    repository,
    dependencies,
    verifyCapabilitiesDisabled,
    processedRow,
    prepared,
    recoveredRow,
    readRow,
  };
};

describe('staging managed-media moderation operational adapter', () => {
  it('binds processing, preparation, recovery, and readback to one exact synthetic owner', async () => {
    const harness = createHarness();

    await expect(
      harness.adapter.processOwnedAsset(ownerId, assetId),
    ).resolves.toEqual({ dtoFor: harness.processedRow });
    expect(harness.worker.processOwnedAsset).toHaveBeenCalledWith(
      ownerId,
      assetId,
    );

    await expect(
      harness.adapter.prepareOwnedRecoveryLease(ownerId, assetId),
    ).resolves.toEqual(harness.prepared);
    expect(harness.preparation.prepareOwnedRecoveryLease).toHaveBeenCalledWith(
      ownerId,
      assetId,
    );

    await expect(
      harness.adapter.recoverExpiredOwnedAsset(ownerId, assetId),
    ).resolves.toEqual({ dtoFor: harness.recoveredRow });
    expect(harness.recovery.recoverExpiredOwnedAsset).toHaveBeenCalledWith(
      ownerId,
      assetId,
    );

    await expect(
      harness.adapter.getOwnedAsset(ownerId, assetId),
    ).resolves.toEqual({ dtoFor: harness.readRow });
    expect(harness.repository.getOwnedById).toHaveBeenCalledWith(
      ownerId,
      assetId,
    );
    expect(harness.dependencies.toOwnerAssetDto).toHaveBeenCalledTimes(3);
    await expect(harness.adapter.verifyCapabilitiesDisabled()).resolves.toBe(
      true,
    );
  });

  it('rejects owner drift before invoking any exact-owner operation', async () => {
    const harness = createHarness();

    await expect(
      harness.adapter.processOwnedAsset(otherOwnerId, assetId),
    ).rejects.toThrow('owner binding failed');
    await expect(
      harness.adapter.prepareOwnedRecoveryLease(otherOwnerId, assetId),
    ).rejects.toThrow('owner binding failed');
    await expect(
      harness.adapter.recoverExpiredOwnedAsset(otherOwnerId, assetId),
    ).rejects.toThrow('owner binding failed');
    await expect(
      harness.adapter.getOwnedAsset(otherOwnerId, assetId),
    ).rejects.toThrow('owner binding failed');
    expect(harness.worker.processOwnedAsset).not.toHaveBeenCalled();
    expect(
      harness.preparation.prepareOwnedRecoveryLease,
    ).not.toHaveBeenCalled();
    expect(harness.recovery.recoverExpiredOwnedAsset).not.toHaveBeenCalled();
    expect(harness.repository.getOwnedById).not.toHaveBeenCalled();
  });

  it('fails closed for malformed identities and missing owner rows', async () => {
    const harness = createHarness();

    await expect(
      harness.adapter.processOwnedAsset(ownerId, 'not-an-asset-id'),
    ).rejects.toThrow();
    await expect(
      harness.adapter.prepareOwnedRecoveryLease(ownerId, 'not-an-asset-id'),
    ).rejects.toThrow();
    await expect(
      harness.adapter.recoverExpiredOwnedAsset(ownerId, 'not-an-asset-id'),
    ).rejects.toThrow();
    expect(harness.worker.processOwnedAsset).not.toHaveBeenCalled();
    expect(
      harness.preparation.prepareOwnedRecoveryLease,
    ).not.toHaveBeenCalled();
    expect(harness.recovery.recoverExpiredOwnedAsset).not.toHaveBeenCalled();

    harness.repository.getOwnedById.mockResolvedValueOnce(null as never);
    await expect(
      harness.adapter.getOwnedAsset(ownerId, assetId),
    ).rejects.toThrow('was not found');
  });

  it('rejects any execution mode outside the pre-enablement boundary', () => {
    expect(() =>
      createStagingManagedMediaModerationOperationalAdapter({
        executionMode: 'invalid' as never,
        db: { kind: 'db' } as never,
        syntheticOwnerId: ownerId,
        worker: { processOwnedAsset: vi.fn() },
        preparation: { prepareOwnedRecoveryLease: vi.fn() },
        recovery: { recoverExpiredOwnedAsset: vi.fn() },
        verifyCapabilitiesDisabled: vi.fn(),
      }),
    ).toThrow('mode is invalid');
  });
});
