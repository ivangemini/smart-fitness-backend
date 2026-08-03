import { describe, expect, it, vi } from 'vitest';

import {
  runStagingManagedMediaDeliveryProcessing,
  StagingManagedMediaDeliveryProcessingError,
  type StagingManagedMediaDeliveryProcessingAdapter,
  type StagingManagedMediaDeliveryProcessingLease,
} from '../src/operations/staging-managed-media-delivery-processing.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const namespace = 'synthetic-delivery-processing';
const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const timestamp = '2026-08-03T22:00:00.000Z';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'delivery-processing-2026-08-03',
  exactBackendSha: 'd'.repeat(40),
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

const lease: StagingManagedMediaDeliveryProcessingLease = Object.freeze({
  assetId,
  assetType: 'avatar',
  stateVersion: 4,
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
  normalizedAt: '2026-08-03T21:59:00.000Z',
  moderatedAt: '2026-08-03T21:59:01.000Z',
};

const createVariants = () =>
  Object.fromEntries(
    ['avatar_64', 'avatar_128', 'avatar_256', 'avatar_512'].map(
      (name, index) => {
        const hash = String(index + 1).repeat(64);
        const size = Number(name.split('_')[1]);
        return [
          name,
          {
            width: size,
            height: size,
            mimeType: 'image/jpeg',
            contentHash: hash,
            url: `https://media.example.test/public/social-media/v1/${assetId}/${name}/${hash}.jpg`,
          },
        ];
      },
    ),
  );

const createDeliveredAsset = () => ({
  schemaVersion: 1 as const,
  assetId,
  assetType: 'avatar' as const,
  state: 'approved' as const,
  stateVersion: 6,
  stateReasonCode: null,
  uploadExpiresAt: '2026-08-03T22:10:00.000Z',
  declaredMediaType: 'image/png' as const,
  declaredByteSize: 128,
  source,
  moderation,
  publicDescriptor: {
    schemaVersion: 1 as const,
    assetId,
    assetType: 'avatar' as const,
    width: 512,
    height: 512,
    aspectRatio: 1,
    placeholder: { type: 'average_color' as const, value: '#123456' },
    variants: createVariants(),
  },
  createdAt: '2026-08-03T21:58:00.000Z',
  updatedAt: timestamp,
  quarantinedAt: '2026-08-03T21:58:30.000Z',
  failedAt: null,
  deletedAt: null,
});

const createAdapter = (
  delivered = createDeliveredAsset(),
): StagingManagedMediaDeliveryProcessingAdapter => ({
  verifyCapabilitiesDisabled: vi.fn(async () => true),
  processOwnedAsset: vi.fn(async () => delivered),
  getOwnedAsset: vi.fn(async () => delivered),
});

const run = (
  adapter: StagingManagedMediaDeliveryProcessingAdapter,
  confirmation = stagingSmokeConfirmation(plan),
) =>
  runStagingManagedMediaDeliveryProcessing({
    plan,
    confirmation,
    syntheticOwnerId: ownerId,
    lease,
    adapter,
    now: () => new Date(timestamp),
  });

describe('staging managed-media delivery processing', () => {
  it('processes, replays, and owner-reads one exact delivered asset', async () => {
    const delivered = createDeliveredAsset();
    const adapter = createAdapter(delivered);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'passed',
      capabilitiesRemainedDisabled: true,
      processingVerified: true,
      descriptorVerified: true,
      replayVerified: true,
      ownerReadVerified: true,
      variantCount: 4,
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
    expect(serialized).not.toContain('media.example.test');
  });

  it('rejects invalid confirmation before adapter access', async () => {
    const adapter = createAdapter();

    await expect(run(adapter, 'INVALID')).rejects.toBeInstanceOf(
      StagingManagedMediaDeliveryProcessingError,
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
      descriptorVerified: false,
      replayVerified: false,
      ownerReadVerified: false,
      variantCount: 0,
    });
    expect(adapter.processOwnedAsset).not.toHaveBeenCalled();
  });

  it('fails closed on an incomplete delivered descriptor', async () => {
    const delivered = createDeliveredAsset();
    const variants = delivered.publicDescriptor.variants;
    const adapter = createAdapter({
      ...delivered,
      publicDescriptor: {
        ...delivered.publicDescriptor,
        variants: {
          avatar_64: variants.avatar_64,
          avatar_128: variants.avatar_128,
          avatar_256: variants.avatar_256,
        },
      },
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'process_owned_asset',
      processingVerified: false,
      descriptorVerified: false,
      variantCount: 0,
    });
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(2);
  });

  it('rejects replay drift without exposing the changed descriptor', async () => {
    const delivered = createDeliveredAsset();
    const adapter = createAdapter(delivered);
    vi.mocked(adapter.processOwnedAsset)
      .mockResolvedValueOnce(delivered)
      .mockResolvedValueOnce({ ...delivered, stateVersion: 7 });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'replay_owned_asset',
      processingVerified: true,
      descriptorVerified: true,
      replayVerified: false,
      ownerReadVerified: false,
    });
    expect(adapter.getOwnedAsset).not.toHaveBeenCalled();
  });

  it('rejects owner read drift after a valid replay', async () => {
    const delivered = createDeliveredAsset();
    const adapter = createAdapter(delivered);
    vi.mocked(adapter.getOwnedAsset).mockResolvedValueOnce({
      ...delivered,
      updatedAt: '2026-08-03T22:00:01.000Z',
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'read_owned_asset',
      replayVerified: true,
      ownerReadVerified: false,
    });
  });

  it('redacts processing exceptions into fixed failed evidence', async () => {
    const secret = `delivery-token=${'x'.repeat(64)}`;
    const adapter = createAdapter();
    vi.mocked(adapter.processOwnedAsset).mockRejectedValue(new Error(secret));

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'process_owned_asset',
    });
    expect(JSON.stringify(evidence)).not.toContain(secret);
  });

  it('fails when capabilities regress after delivery', async () => {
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
      descriptorVerified: true,
      replayVerified: true,
      ownerReadVerified: true,
    });
  });
});
