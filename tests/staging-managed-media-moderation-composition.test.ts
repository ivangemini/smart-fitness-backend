import { describe, expect, it, vi } from 'vitest';

import { runStagingManagedMediaModerationProcessing } from '../src/operations/staging-managed-media-moderation-processing.js';
import { createStagingManagedMediaQuarantineLeaseProvider } from '../src/operations/staging-managed-media-quarantine-lease.js';
import type { StagingManagedMediaSmokeAdapter } from '../src/operations/staging-managed-media-smoke-contracts.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const namespace = 'synthetic-moderation-composition';
const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const timestamp = '2026-08-03T10:00:00.000Z';
const fixtureBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'moderation-composition-2026-08-03',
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

const fixture = {
  fixtureId: `${namespace}-avatar-1`,
  idempotencyKey: `${namespace}-avatar-idempotency-1`,
  assetType: 'avatar' as const,
  mediaType: 'image/png' as const,
  bytes: fixtureBytes,
  allowedUploadHostname: 'signed-upload.example.test',
};

const pendingAsset = {
  schemaVersion: 1 as const,
  assetId,
  assetType: 'avatar' as const,
  state: 'upload_pending' as const,
  stateVersion: 1,
  stateReasonCode: null,
  uploadExpiresAt: '2026-08-03T10:10:00.000Z',
  declaredMediaType: 'image/png' as const,
  declaredByteSize: fixtureBytes.byteLength,
  source: null,
  moderation: null,
  publicDescriptor: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  quarantinedAt: null,
  failedAt: null,
  deletedAt: null,
};

const source = {
  validationVersion: 1 as const,
  mediaType: 'image/png' as const,
  byteSize: fixtureBytes.byteLength,
  width: 2,
  height: 2,
  pixelCount: 4,
  sha256: 'e'.repeat(64),
};

const quarantinedAsset = {
  ...pendingAsset,
  state: 'quarantined' as const,
  stateVersion: 2,
  source,
  updatedAt: '2026-08-03T10:00:01.000Z',
  quarantinedAt: '2026-08-03T10:00:01.000Z',
};

const processedAsset = {
  ...quarantinedAsset,
  stateVersion: 4,
  moderation: {
    schemaVersion: 1 as const,
    policyVersion: 'social-image-v1' as const,
    decision: 'allow' as const,
    reasonCodes: [],
    failureCode: null,
    normalizedAt: '2026-08-03T10:00:02.000Z',
    moderatedAt: '2026-08-03T10:00:03.000Z',
  },
  updatedAt: '2026-08-03T10:00:03.000Z',
};

const deletedAsset = {
  ...processedAsset,
  state: 'deleted' as const,
  stateVersion: 5,
  stateReasonCode: 'user_deleted' as const,
  updatedAt: '2026-08-03T10:00:04.000Z',
  deletedAt: '2026-08-03T10:00:04.000Z',
};

const createResult = {
  asset: pendingAsset,
  upload: {
    schemaVersion: 1 as const,
    method: 'PUT' as const,
    url: `https://${fixture.allowedUploadHostname}/private/source?signature=private`,
    headers: {
      'content-type': fixture.mediaType,
      'content-length': String(fixtureBytes.byteLength),
    },
    expiresAt: pendingAsset.uploadExpiresAt,
  },
};

describe('staging managed-media moderation composition', () => {
  it('processes the leased asset and refreshes deletion to the resulting state version', async () => {
    let currentAsset = quarantinedAsset;
    const deleteVersions: number[] = [];
    const verifyCapabilitiesDisabled = vi.fn(async () => true);
    const smokeAdapter: StagingManagedMediaSmokeAdapter = {
      verifyCapabilitiesDisabled,
      createUpload: vi.fn(async () => createResult),
      putSignedUpload: vi.fn(async () => undefined),
      completeUpload: vi.fn(async () => quarantinedAsset),
      getAsset: vi.fn(async () => currentAsset),
      deleteAsset: vi.fn(async (_assetId, input) => {
        deleteVersions.push(input.expectedStateVersion);
        currentAsset = deletedAsset;
        return deletedAsset;
      }),
    };
    const moderationAdapter = {
      verifyCapabilitiesDisabled,
      processOwnedAsset: vi.fn(async () => {
        currentAsset = processedAsset;
        return processedAsset;
      }),
      getOwnedAsset: vi.fn(async () => processedAsset),
    };

    const result = await createStagingManagedMediaQuarantineLeaseProvider({
      adapter: smokeAdapter,
      now: () => new Date(timestamp),
    }).withQuarantinedAsset(
      {
        plan,
        confirmation: stagingSmokeConfirmation(plan),
        fixture,
      },
      (lease) =>
        runStagingManagedMediaModerationProcessing({
          plan,
          confirmation: stagingSmokeConfirmation(plan),
          syntheticOwnerId: ownerId,
          lease,
          adapter: moderationAdapter,
          now: () => new Date(timestamp),
        }),
    );

    expect(result.callback).toEqual({ started: true, outcome: 'passed' });
    expect(result.result).toMatchObject({
      outcome: 'passed',
      processingVerified: true,
      replayVerified: true,
      ownerReadVerified: true,
      decision: 'allow',
    });
    expect(result.media).toMatchObject({
      outcome: 'passed',
      assetDeleted: true,
      replayVerified: true,
      cleanupAttempted: false,
    });
    expect(deleteVersions).toEqual([4, 1]);
    expect(moderationAdapter.processOwnedAsset).toHaveBeenCalledTimes(2);
    expect(moderationAdapter.processOwnedAsset).toHaveBeenCalledWith(
      ownerId,
      assetId,
    );

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(ownerId);
    expect(serialized).not.toContain(assetId);
    expect(serialized).not.toContain(source.sha256);
    expect(serialized).not.toContain(createResult.upload.url);
  });
});
