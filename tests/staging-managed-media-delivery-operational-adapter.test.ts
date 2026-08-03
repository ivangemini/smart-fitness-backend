import { describe, expect, it, vi } from 'vitest';

import {
  createStagingManagedMediaDeliveryOperationalAdapter,
  type StagingManagedMediaDeliveryOperationalDependencies,
} from '../src/operations/staging-managed-media-delivery-operational-adapter.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const otherOwnerId = '22222222-2222-4222-8222-222222222222';
const assetId = '33333333-3333-4333-8333-333333333333';

const createHarness = () => {
  const deliveredRow = { id: assetId, state: 'approved' } as never;
  const readRow = { id: assetId, state: 'approved' } as never;
  const worker = {
    processOwnedAsset: vi.fn(async () => deliveredRow),
  };
  const repository = {
    getOwnedById: vi.fn(async () => readRow),
  };
  const dependencies: StagingManagedMediaDeliveryOperationalDependencies = {
    createRepository: vi.fn(() => repository),
    toOwnerAssetDto: vi.fn((row) => ({ dtoFor: row })),
  };
  const verifyCapabilitiesDisabled = vi.fn(async () => true);
  const adapter = createStagingManagedMediaDeliveryOperationalAdapter(
    {
      executionMode: 'staging_pre_enablement',
      db: { kind: 'db' } as never,
      syntheticOwnerId: ownerId,
      worker,
      verifyCapabilitiesDisabled,
    },
    dependencies,
  );
  return {
    adapter,
    worker,
    repository,
    dependencies,
    deliveredRow,
    readRow,
  };
};

describe('staging managed-media delivery operational adapter', () => {
  it('binds delivery processing and readback to one exact synthetic owner', async () => {
    const harness = createHarness();

    await expect(
      harness.adapter.processOwnedAsset(ownerId, assetId),
    ).resolves.toEqual({ dtoFor: harness.deliveredRow });
    expect(harness.worker.processOwnedAsset).toHaveBeenCalledWith(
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
    expect(harness.dependencies.toOwnerAssetDto).toHaveBeenCalledTimes(2);
    await expect(harness.adapter.verifyCapabilitiesDisabled()).resolves.toBe(
      true,
    );
  });

  it('rejects owner drift before worker or repository access', async () => {
    const harness = createHarness();

    await expect(
      harness.adapter.processOwnedAsset(otherOwnerId, assetId),
    ).rejects.toThrow('owner binding failed');
    await expect(
      harness.adapter.getOwnedAsset(otherOwnerId, assetId),
    ).rejects.toThrow('owner binding failed');
    expect(harness.worker.processOwnedAsset).not.toHaveBeenCalled();
    expect(harness.repository.getOwnedById).not.toHaveBeenCalled();
  });

  it('fails closed for malformed identity and missing owner rows', async () => {
    const harness = createHarness();

    await expect(
      harness.adapter.processOwnedAsset(ownerId, 'not-an-asset-id'),
    ).rejects.toThrow();
    expect(harness.worker.processOwnedAsset).not.toHaveBeenCalled();

    harness.repository.getOwnedById.mockResolvedValueOnce(null as never);
    await expect(
      harness.adapter.getOwnedAsset(ownerId, assetId),
    ).rejects.toThrow('was not found');
  });

  it('rejects any execution mode outside pre-enablement', () => {
    expect(() =>
      createStagingManagedMediaDeliveryOperationalAdapter({
        executionMode: 'invalid' as never,
        db: { kind: 'db' } as never,
        syntheticOwnerId: ownerId,
        worker: { processOwnedAsset: vi.fn() },
        verifyCapabilitiesDisabled: vi.fn(),
      }),
    ).toThrow('mode is invalid');
  });
});
