import { describe, expect, it, vi } from 'vitest';

import {
  runStagingManagedMediaModerationRecovery,
  StagingManagedMediaModerationRecoveryError,
  type StagingManagedMediaModerationRecoveryAdapter,
  type StagingManagedMediaExpiredProcessingLease,
} from '../src/operations/staging-managed-media-moderation-recovery.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const namespace = 'synthetic-moderation-recovery';
const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const timestamp = '2026-08-03T20:00:00.000Z';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'moderation-recovery-2026-08-03',
  exactBackendSha: 'c'.repeat(40),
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

const lease: StagingManagedMediaExpiredProcessingLease = Object.freeze({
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
  sha256: 'd'.repeat(64),
};

const createRecoveredAsset = () => ({
  schemaVersion: 1 as const,
  assetId,
  assetType: 'avatar' as const,
  state: 'quarantined' as const,
  stateVersion: 8,
  stateReasonCode: 'worker_lease_expired' as const,
  uploadExpiresAt: '2026-08-03T20:10:00.000Z',
  declaredMediaType: 'image/png' as const,
  declaredByteSize: 128,
  source,
  moderation: null,
  publicDescriptor: null,
  createdAt: timestamp,
  updatedAt: '2026-08-03T20:00:01.000Z',
  quarantinedAt: '2026-08-03T19:59:00.000Z',
  failedAt: null,
  deletedAt: null,
});

const createAdapter = (
  recovered = createRecoveredAsset(),
): StagingManagedMediaModerationRecoveryAdapter => ({
  verifyCapabilitiesDisabled: vi.fn(async () => true),
  recoverExpiredOwnedAsset: vi.fn(async () => recovered),
  getOwnedAsset: vi.fn(async () => recovered),
});

const run = (
  adapter: StagingManagedMediaModerationRecoveryAdapter,
  confirmation = stagingSmokeConfirmation(plan),
) =>
  runStagingManagedMediaModerationRecovery({
    plan,
    confirmation,
    syntheticOwnerId: ownerId,
    lease,
    adapter,
    now: () => new Date(timestamp),
  });

describe('staging managed-media moderation recovery', () => {
  it('recovers, replays, and owner-reads one exact expired processing asset', async () => {
    const recovered = createRecoveredAsset();
    const adapter = createAdapter(recovered);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'passed',
      capabilitiesRemainedDisabled: true,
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

  it('rejects invalid confirmation before invoking the adapter', async () => {
    const adapter = createAdapter();

    await expect(run(adapter, 'INVALID')).rejects.toBeInstanceOf(
      StagingManagedMediaModerationRecoveryError,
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
      recoveryVerified: false,
      replayVerified: false,
      ownerReadVerified: false,
    });
    expect(adapter.recoverExpiredOwnedAsset).not.toHaveBeenCalled();
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(1);
  });

  it('fails closed on an invalid recovered state and still checks capabilities after', async () => {
    const adapter = createAdapter({
      ...createRecoveredAsset(),
      stateReasonCode: null,
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'recover_owned_asset',
      capabilitiesRemainedDisabled: true,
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
      recoveryVerified: true,
      replayVerified: false,
      ownerReadVerified: false,
    });
    expect(adapter.getOwnedAsset).not.toHaveBeenCalled();
  });

  it('rejects owner read drift after an otherwise valid replay', async () => {
    const recovered = createRecoveredAsset();
    const adapter = createAdapter(recovered);
    vi.mocked(adapter.getOwnedAsset).mockResolvedValueOnce({
      ...recovered,
      updatedAt: '2026-08-03T20:00:02.000Z',
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'read_owned_asset',
      recoveryVerified: true,
      replayVerified: true,
      ownerReadVerified: false,
    });
  });

  it('redacts recovery exceptions into fixed failed evidence', async () => {
    const secret = `provider-token=${'x'.repeat(64)}`;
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

  it('fails when capabilities regress after otherwise valid recovery', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.verifyCapabilitiesDisabled)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'capabilities_after',
      capabilitiesRemainedDisabled: false,
      recoveryVerified: true,
      replayVerified: true,
      ownerReadVerified: true,
    });
  });
});
