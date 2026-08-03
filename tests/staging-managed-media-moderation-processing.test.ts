import { describe, expect, it, vi } from 'vitest';

import {
  runStagingManagedMediaModerationProcessing,
  StagingManagedMediaModerationProcessingError,
  type StagingManagedMediaModerationProcessingAdapter,
} from '../src/operations/staging-managed-media-moderation-processing.js';
import type { StagingManagedMediaQuarantineLease } from '../src/operations/staging-managed-media-quarantine-lease.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const namespace = 'synthetic-moderation-processing';
const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const timestamp = '2026-08-03T10:00:00.000Z';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'moderation-processing-2026-08-03',
  exactBackendSha: 'b'.repeat(40),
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

const lease: StagingManagedMediaQuarantineLease = Object.freeze({
  assetId,
  assetType: 'avatar',
  stateVersion: 2,
});

const source = {
  validationVersion: 1 as const,
  mediaType: 'image/png' as const,
  byteSize: 128,
  width: 16,
  height: 8,
  pixelCount: 128,
  sha256: 'c'.repeat(64),
};

const createProcessedAsset = (
  decision: 'allow' | 'review_required' | 'reject' = 'allow',
) => ({
  schemaVersion: 1 as const,
  assetId,
  assetType: 'avatar' as const,
  state:
    decision === 'allow'
      ? ('quarantined' as const)
      : decision === 'review_required'
        ? ('review_required' as const)
        : ('rejected' as const),
  stateVersion: 4,
  stateReasonCode:
    decision === 'allow'
      ? null
      : decision === 'review_required'
        ? ('moderation_review_required' as const)
        : ('moderation_rejected' as const),
  uploadExpiresAt: '2026-08-03T10:10:00.000Z',
  declaredMediaType: 'image/png' as const,
  declaredByteSize: 128,
  source,
  moderation: {
    schemaVersion: 1 as const,
    policyVersion: 'social-image-v1' as const,
    decision,
    reasonCodes: [],
    failureCode: null,
    normalizedAt: '2026-08-03T10:00:01.000Z',
    moderatedAt: '2026-08-03T10:00:02.000Z',
  },
  publicDescriptor: null,
  createdAt: timestamp,
  updatedAt: '2026-08-03T10:00:02.000Z',
  quarantinedAt: '2026-08-03T10:00:00.500Z',
  failedAt: null,
  deletedAt: null,
});

const createAdapter = (
  processed = createProcessedAsset(),
): StagingManagedMediaModerationProcessingAdapter => ({
  verifyCapabilitiesDisabled: vi.fn(async () => true),
  processOwnedAsset: vi.fn(async () => processed),
  getOwnedAsset: vi.fn(async () => processed),
});

const run = (
  adapter: StagingManagedMediaModerationProcessingAdapter,
  confirmation = stagingSmokeConfirmation(plan),
) =>
  runStagingManagedMediaModerationProcessing({
    plan,
    confirmation,
    syntheticOwnerId: ownerId,
    lease,
    adapter,
    now: () => new Date(timestamp),
  });

describe('staging managed-media moderation processing', () => {
  it.each(['allow', 'review_required', 'reject'] as const)(
    'processes, replays, and owner-reads an exact %s result',
    async (decision) => {
      const processed = createProcessedAsset(decision);
      const adapter = createAdapter(processed);

      const evidence = await run(adapter);

      expect(evidence).toMatchObject({
        outcome: 'passed',
        capabilitiesRemainedDisabled: true,
        processingVerified: true,
        replayVerified: true,
        ownerReadVerified: true,
        decision,
      });
      expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(2);
      expect(adapter.processOwnedAsset).toHaveBeenNthCalledWith(
        1,
        ownerId,
        assetId,
      );
      expect(adapter.processOwnedAsset).toHaveBeenNthCalledWith(
        2,
        ownerId,
        assetId,
      );
      expect(adapter.getOwnedAsset).toHaveBeenCalledWith(ownerId, assetId);

      const serialized = JSON.stringify(evidence);
      expect(serialized).not.toContain(ownerId);
      expect(serialized).not.toContain(assetId);
      expect(serialized).not.toContain(source.sha256);
    },
  );

  it('rejects invalid confirmation before invoking the adapter', async () => {
    const adapter = createAdapter();

    await expect(run(adapter, 'INVALID')).rejects.toBeInstanceOf(
      StagingManagedMediaModerationProcessingError,
    );
    expect(adapter.verifyCapabilitiesDisabled).not.toHaveBeenCalled();
    expect(adapter.processOwnedAsset).not.toHaveBeenCalled();
  });

  it('stops before processing when public capabilities are enabled', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.verifyCapabilitiesDisabled).mockResolvedValueOnce(false);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'capabilities_before',
      capabilitiesRemainedDisabled: false,
      processingVerified: false,
      decision: 'not_observed',
    });
    expect(adapter.processOwnedAsset).not.toHaveBeenCalled();
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(1);
  });

  it('fails closed on inconsistent moderation state and still verifies capabilities after', async () => {
    const adapter = createAdapter({
      ...createProcessedAsset('reject'),
      state: 'quarantined',
      stateReasonCode: null,
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'process_owned_asset',
      capabilitiesRemainedDisabled: true,
      processingVerified: false,
      replayVerified: false,
      ownerReadVerified: false,
      decision: 'not_observed',
    });
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(2);
  });

  it('rejects replay drift without exposing the changed payload', async () => {
    const processed = createProcessedAsset();
    const adapter = createAdapter(processed);
    vi.mocked(adapter.processOwnedAsset)
      .mockResolvedValueOnce(processed)
      .mockResolvedValueOnce({ ...processed, stateVersion: 5 });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'replay_owned_asset',
      processingVerified: true,
      replayVerified: false,
      ownerReadVerified: false,
      decision: 'allow',
    });
    expect(adapter.getOwnedAsset).not.toHaveBeenCalled();
  });

  it('redacts processing exceptions into fixed failed evidence', async () => {
    const secret = `provider-token=${'x'.repeat(64)}`;
    const adapter = createAdapter();
    vi.mocked(adapter.processOwnedAsset).mockRejectedValue(new Error(secret));

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'process_owned_asset',
    });
    expect(JSON.stringify(evidence)).not.toContain(secret);
  });

  it('fails when capabilities regress after otherwise valid processing', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.verifyCapabilitiesDisabled)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'capabilities_after',
      capabilitiesRemainedDisabled: false,
      processingVerified: true,
      replayVerified: true,
      ownerReadVerified: true,
    });
  });
});
