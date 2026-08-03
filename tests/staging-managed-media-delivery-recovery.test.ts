import { describe, expect, it, vi } from 'vitest';

import {
  runStagingManagedMediaDeliveryRecovery,
  StagingManagedMediaDeliveryRecoveryError,
  type StagingManagedMediaDeliveryRecoveryAdapter,
  type StagingManagedMediaExpiredDeliveryLease,
} from '../src/operations/staging-managed-media-delivery-recovery.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const namespace = 'synthetic-delivery-recovery';
const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const timestamp = '2026-08-03T22:30:00.000Z';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'delivery-recovery-2026-08-03',
  exactBackendSha: 'f'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: namespace,
  requestTimeoutMs: 1_000,
  maxSteps: 1,
  capabilitiesMustRemainDisabled: true,
  steps: [
    {
      id: 'capabilities-disabled',
      method: 'GET',
      path: '/v1/capabilities',
      expectedStatuses: [200],
      verification: 'capabilities_disabled',
    },
  ],
};

const lease: StagingManagedMediaExpiredDeliveryLease = Object.freeze({
  assetId,
  assetType: 'avatar',
  stateVersion: 7,
});

const source = {
  validationVersion: 1 as const,
  mediaType: 'image/png' as const,
  byteSize: 128,
  width: 16,
  height: 8,
  pixelCount: 128,
  sha256: 'a'.repeat(64),
};

const moderation = {
  schemaVersion: 1 as const,
  policyVersion: 'social-image-v1' as const,
  decision: 'allow' as const,
  reasonCodes: [],
  failureCode: null,
  normalizedAt: '2026-08-03T22:28:00.000Z',
  moderatedAt: '2026-08-03T22:28:01.000Z',
};

const createRecoveredAsset = () => ({
  schemaVersion: 1 as const,
  assetId,
  assetType: 'avatar' as const,
  state: 'quarantined' as const,
  stateVersion: 8,
  stateReasonCode: 'worker_lease_expired' as const,
  uploadExpiresAt: '2026-08-03T22:40:00.000Z',
  declaredMediaType: 'image/png' as const,
  declaredByteSize: 128,
  source,
  moderation,
  publicDescriptor: null,
  createdAt: '2026-08-03T22:27:00.000Z',
  updatedAt: timestamp,
  quarantinedAt: '2026-08-03T22:27:30.000Z',
  failedAt: null,
  deletedAt: null,
});

const createAdapter = (
  recovered = createRecoveredAsset(),
): StagingManagedMediaDeliveryRecoveryAdapter => ({
  verifyCapabilitiesDisabled: vi.fn(async () => true),
  recoverExpiredOwnedAsset: vi.fn(async () => recovered),
  getOwnedAsset: vi.fn(async () => recovered),
});

const run = (
  adapter: StagingManagedMediaDeliveryRecoveryAdapter,
  confirmation = stagingSmokeConfirmation(plan),
) =>
  runStagingManagedMediaDeliveryRecovery({
    plan,
    confirmation,
    syntheticOwnerId: ownerId,
    lease,
    adapter,
    now: () => new Date(timestamp),
  });

describe('staging managed-media delivery recovery', () => {
  it('recovers, replays, and owner-reads one exact expired delivery asset', async () => {
    const recovered = createRecoveredAsset();
    const adapter = createAdapter(recovered);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'passed',
      capabilitiesRemainedDisabled: true,
      immutablePrefixCleanupVerified: true,
      recoveryVerified: true,
      replayVerified: true,
      ownerReadVerified: true,
    });
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(2);
    expect(adapter.recoverExpiredOwnedAsset).toHaveBeenNthCalledWith(
      1,
      ownerId,
      assetId,
    );
    expect(adapter.recoverExpiredOwnedAsset).toHaveBeenNthCalledWith(
      2,
      ownerId,
      assetId,
    );
    expect(adapter.getOwnedAsset).toHaveBeenCalledWith(ownerId, assetId);

    const serialized = JSON.stringify(evidence);
    expect(serialized).not.toContain(ownerId);
    expect(serialized).not.toContain(assetId);
    expect(serialized).not.toContain(source.sha256);
  });

  it('rejects invalid confirmation before adapter access', async () => {
    const adapter = createAdapter();

    await expect(run(adapter, 'INVALID')).rejects.toBeInstanceOf(
      StagingManagedMediaDeliveryRecoveryError,
    );
    expect(adapter.verifyCapabilitiesDisabled).not.toHaveBeenCalled();
    expect(adapter.recoverExpiredOwnedAsset).not.toHaveBeenCalled();
  });

  it('stops before recovery when public capabilities are enabled', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.verifyCapabilitiesDisabled).mockResolvedValueOnce(false);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'capabilities_before',
      capabilitiesRemainedDisabled: false,
      immutablePrefixCleanupVerified: false,
      recoveryVerified: false,
      replayVerified: false,
      ownerReadVerified: false,
    });
    expect(adapter.recoverExpiredOwnedAsset).not.toHaveBeenCalled();
  });

  it('fails closed on an invalid recovered state', async () => {
    const adapter = createAdapter({
      ...createRecoveredAsset(),
      stateReasonCode: null,
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'recover_owned_asset',
      immutablePrefixCleanupVerified: false,
      recoveryVerified: false,
      replayVerified: false,
      ownerReadVerified: false,
    });
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(2);
  });

  it('rejects replay drift without exposing the changed payload', async () => {
    const recovered = createRecoveredAsset();
    const adapter = createAdapter(recovered);
    vi.mocked(adapter.recoverExpiredOwnedAsset)
      .mockResolvedValueOnce(recovered)
      .mockResolvedValueOnce({ ...recovered, stateVersion: 9 });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'replay_owned_asset',
      immutablePrefixCleanupVerified: true,
      recoveryVerified: true,
      replayVerified: false,
      ownerReadVerified: false,
    });
    expect(adapter.getOwnedAsset).not.toHaveBeenCalled();
  });

  it('rejects owner read drift after a valid replay', async () => {
    const recovered = createRecoveredAsset();
    const adapter = createAdapter(recovered);
    vi.mocked(adapter.getOwnedAsset).mockResolvedValueOnce({
      ...recovered,
      updatedAt: '2026-08-03T22:30:01.000Z',
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'read_owned_asset',
      replayVerified: true,
      ownerReadVerified: false,
    });
  });

  it('redacts recovery exceptions into fixed failed evidence', async () => {
    const secret = `delivery-token=${'x'.repeat(64)}`;
    const adapter = createAdapter();
    vi.mocked(adapter.recoverExpiredOwnedAsset).mockRejectedValue(
      new Error(secret),
    );

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'recover_owned_asset',
    });
    expect(JSON.stringify(evidence)).not.toContain(secret);
  });

  it('fails when capabilities regress after recovery', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.verifyCapabilitiesDisabled)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'capabilities_after',
      capabilitiesRemainedDisabled: false,
      immutablePrefixCleanupVerified: true,
      recoveryVerified: true,
      replayVerified: true,
      ownerReadVerified: true,
    });
  });
});
