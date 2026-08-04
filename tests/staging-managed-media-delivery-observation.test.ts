import { describe, expect, it, vi } from 'vitest';

import {
  runStagingManagedMediaDeliveryObservation,
  StagingManagedMediaDeliveryObservationError,
  type StagingManagedMediaDeliveryObservationAdapter,
} from '../src/operations/staging-managed-media-delivery-observation.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const timestamp = '2026-08-04T00:00:00.000Z';
const deliveryHostname = 'media.example.test';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'delivery-observation-2026-08-04',
  exactBackendSha: 'e'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: 'synthetic-delivery-observation',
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
  normalizedAt: '2026-08-03T23:59:00.000Z',
  moderatedAt: '2026-08-03T23:59:01.000Z',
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
            url: `https://${deliveryHostname}/public/social-media/v1/${assetId}/${name}/${hash}.jpg`,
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
  uploadExpiresAt: '2026-08-04T00:10:00.000Z',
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
  createdAt: '2026-08-03T23:58:00.000Z',
  updatedAt: timestamp,
  quarantinedAt: '2026-08-03T23:58:30.000Z',
  failedAt: null,
  deletedAt: null,
});

const createDeletedAsset = () => ({
  ...createDeliveredAsset(),
  state: 'deleted' as const,
  stateVersion: 7,
  stateReasonCode: 'user_deleted' as const,
  publicDescriptor: null,
  updatedAt: '2026-08-04T00:00:01.000Z',
  deletedAt: '2026-08-04T00:00:01.000Z',
});

const availableObservation = (url: string) => ({
  status: 200 as const,
  contentType: 'image/jpeg' as const,
  cacheControl: 'public, max-age=31536000, immutable',
  contentHash: url.split('/').at(-1)!.replace('.jpg', ''),
});

const deletedObservation = () => ({
  status: 404 as const,
  contentType: null,
  cacheControl: null,
  contentHash: null,
});

const createAdapter = (): StagingManagedMediaDeliveryObservationAdapter => {
  const delivered = createDeliveredAsset();
  const deleted = createDeletedAsset();
  let isDeleted = false;
  return {
    verifyCapabilitiesDisabled: vi.fn(async () => true),
    getOwnedAsset: vi.fn(async () => (isDeleted ? deleted : delivered)),
    observePublicVariant: vi.fn(async (url: string) =>
      isDeleted ? deletedObservation() : availableObservation(url),
    ),
    deleteOwnedAsset: vi.fn(async () => {
      isDeleted = true;
      return deleted;
    }),
  };
};

const run = (
  adapter: StagingManagedMediaDeliveryObservationAdapter,
  confirmation = stagingSmokeConfirmation(plan),
  trustedDeliveryHostname = deliveryHostname,
) =>
  runStagingManagedMediaDeliveryObservation({
    plan,
    confirmation,
    syntheticOwnerId: ownerId,
    assetId,
    trustedDeliveryHostname,
    adapter,
    now: () => new Date(timestamp),
  });

describe('staging managed-media delivery observation', () => {
  it('observes immutable replay and verifies policy-required deletion', async () => {
    const adapter = createAdapter();

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'passed',
      capabilitiesRemainedDisabled: true,
      descriptorVerified: true,
      trustedHostnameVerified: true,
      immutableCacheVerified: true,
      contentIdentityVerified: true,
      replayVerified: true,
      privateScopeLeakageRejected: true,
      deletionVerified: true,
      variantDeletionVerified: true,
      variantCount: 4,
      deliveryHostname,
    });
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(2);
    expect(adapter.getOwnedAsset).toHaveBeenNthCalledWith(1, ownerId, assetId);
    expect(adapter.deleteOwnedAsset).toHaveBeenCalledWith(ownerId, assetId, 6);
    expect(adapter.getOwnedAsset).toHaveBeenNthCalledWith(2, ownerId, assetId);
    expect(adapter.observePublicVariant).toHaveBeenCalledTimes(12);

    const serialized = JSON.stringify(evidence);
    expect(serialized).not.toContain(ownerId);
    expect(serialized).not.toContain(assetId);
    expect(serialized).not.toContain(source.sha256);
    expect(serialized).not.toContain('/public/social-media/');
  });

  it('rejects invalid confirmation before adapter access', async () => {
    const adapter = createAdapter();

    await expect(run(adapter, 'INVALID')).rejects.toBeInstanceOf(
      StagingManagedMediaDeliveryObservationError,
    );
    expect(adapter.verifyCapabilitiesDisabled).not.toHaveBeenCalled();
  });

  it('fails closed when the descriptor uses an untrusted hostname', async () => {
    const adapter = createAdapter();

    const evidence = await run(
      adapter,
      stagingSmokeConfirmation(plan),
      'cdn.example.test',
    );

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'read_owned_asset',
      trustedHostnameVerified: false,
      deletionVerified: false,
    });
    expect(adapter.observePublicVariant).not.toHaveBeenCalled();
    expect(adapter.deleteOwnedAsset).not.toHaveBeenCalled();
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(2);
  });

  it('rejects mutable cache metadata before deletion', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.observePublicVariant).mockResolvedValueOnce({
      ...availableObservation(
        createDeliveredAsset().publicDescriptor.variants.avatar_64.url,
      ),
      cacheControl: 'public, max-age=60',
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'observe_variants',
      immutableCacheVerified: false,
      deletionVerified: false,
    });
    expect(adapter.deleteOwnedAsset).not.toHaveBeenCalled();
  });

  it('rejects replay drift without exposing variant identity', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.observePublicVariant)
      .mockImplementation(async (url: string) => availableObservation(url))
      .mockResolvedValueOnce(
        availableObservation(
          createDeliveredAsset().publicDescriptor.variants.avatar_64.url,
        ),
      )
      .mockResolvedValueOnce(
        availableObservation(
          createDeliveredAsset().publicDescriptor.variants.avatar_128.url,
        ),
      )
      .mockResolvedValueOnce(
        availableObservation(
          createDeliveredAsset().publicDescriptor.variants.avatar_256.url,
        ),
      )
      .mockResolvedValueOnce(
        availableObservation(
          createDeliveredAsset().publicDescriptor.variants.avatar_512.url,
        ),
      )
      .mockResolvedValueOnce({
        ...availableObservation(
          createDeliveredAsset().publicDescriptor.variants.avatar_64.url,
        ),
        cacheControl: 'immutable, public, max-age=31536000',
      });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'replay_variants',
      replayVerified: false,
      deletionVerified: false,
    });
    expect(adapter.deleteOwnedAsset).not.toHaveBeenCalled();
  });

  it('fails when a deleted variant remains observable', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.observePublicVariant).mockImplementation(
      async (url: string) => availableObservation(url),
    );

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'verify_variants_deleted',
      deletionVerified: true,
      variantDeletionVerified: false,
    });
  });
});
