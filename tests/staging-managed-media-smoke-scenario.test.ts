import { describe, expect, it, vi } from 'vitest';

import {
  runStagingManagedMediaSmokeScenario,
  type StagingManagedMediaSmokeAdapter,
} from '../src/operations/staging-managed-media-smoke-scenario.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const backendSha = 'c'.repeat(40);
const fixtureNamespace = 'synthetic-release-2026-08-03';
const assetId = '11111111-1111-4111-8111-111111111111';
const otherAssetId = '22222222-2222-4222-8222-222222222222';
const timestamp = '2026-08-03T10:00:00.000Z';
const uploadExpiry = '2026-08-03T10:10:00.000Z';
const fixtureBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'release-2026-08-03',
  exactBackendSha: backendSha,
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: fixtureNamespace,
  requestTimeoutMs: 1_000,
  maxSteps: 2,
  capabilitiesMustRemainDisabled: true,
  steps: [
    {
      id: 'health',
      method: 'GET',
      path: '/health',
      expectedStatuses: [200],
    },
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
  fixtureId: `${fixtureNamespace}-media-1`,
  idempotencyKey: `${fixtureNamespace}-media-upload-0001`,
  assetType: 'avatar' as const,
  mediaType: 'image/png' as const,
  bytes: fixtureBytes,
  allowedUploadHostname: 'signed-upload.example.test',
};

const pendingAsset = (id = assetId) => ({
  schemaVersion: 1 as const,
  assetId: id,
  assetType: 'avatar' as const,
  state: 'upload_pending' as const,
  stateVersion: 1,
  stateReasonCode: null,
  uploadExpiresAt: uploadExpiry,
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
});

const source = {
  validationVersion: 1 as const,
  mediaType: 'image/png' as const,
  byteSize: fixtureBytes.byteLength,
  width: 2,
  height: 2,
  pixelCount: 4,
  sha256: 'd'.repeat(64),
};

const quarantinedAsset = (id = assetId) => ({
  ...pendingAsset(id),
  state: 'quarantined' as const,
  stateVersion: 2,
  source,
  updatedAt: '2026-08-03T10:00:01.000Z',
  quarantinedAt: '2026-08-03T10:00:01.000Z',
});

const deletedAsset = (id = assetId) => ({
  ...quarantinedAsset(id),
  state: 'deleted' as const,
  stateVersion: 3,
  stateReasonCode: 'user_deleted' as const,
  updatedAt: '2026-08-03T10:00:02.000Z',
  deletedAt: '2026-08-03T10:00:02.000Z',
});

const signedUpload = (hostname = fixture.allowedUploadHostname) => ({
  schemaVersion: 1 as const,
  method: 'PUT' as const,
  url: `https://${hostname}/private/source?signature=private-signature`,
  headers: {
    'content-type': 'image/png',
    'content-length': String(fixtureBytes.byteLength),
    'x-provider-private-token': 'private-upload-header',
  },
  expiresAt: uploadExpiry,
});

const createResult = (id = assetId, hostname?: string) => ({
  asset: pendingAsset(id),
  upload: signedUpload(hostname),
});

const createAdapter = (): StagingManagedMediaSmokeAdapter => ({
  verifyCapabilitiesDisabled: vi
    .fn<() => Promise<boolean>>()
    .mockResolvedValue(true),
  createUpload: vi.fn().mockResolvedValue(createResult()),
  putSignedUpload: vi.fn().mockResolvedValue(undefined),
  completeUpload: vi.fn().mockResolvedValue(quarantinedAsset()),
  getAsset: vi.fn().mockResolvedValue(quarantinedAsset()),
  deleteAsset: vi.fn().mockResolvedValue(deletedAsset()),
});

const run = (
  adapter: StagingManagedMediaSmokeAdapter,
  fixtureOverride: unknown = fixture,
) =>
  runStagingManagedMediaSmokeScenario({
    plan,
    confirmation: stagingSmokeConfirmation(plan),
    fixture: fixtureOverride,
    adapter,
    now: () => new Date(timestamp),
  });

describe('staging managed-media smoke scenario core', () => {
  it('verifies bounded create, upload, completion, reads, deletion, and replays', async () => {
    const adapter = createAdapter();

    const evidence = await run(adapter);

    expect(evidence.outcome).toBe('passed');
    expect(evidence.capabilitiesRemainedDisabled).toBe(true);
    expect(evidence.assetDeleted).toBe(true);
    expect(evidence.replayVerified).toBe(true);
    expect(evidence.cleanupAttempted).toBe(false);
    expect(evidence.steps.map((step) => step.id)).toEqual([
      'capabilities_before',
      'create_upload',
      'replay_create_upload',
      'signed_upload',
      'complete_upload',
      'replay_complete_upload',
      'get_quarantined_asset',
      'delete_asset',
      'replay_delete_asset',
      'capabilities_after',
    ]);

    expect(adapter.createUpload).toHaveBeenCalledTimes(2);
    expect(adapter.putSignedUpload).toHaveBeenCalledWith({
      method: 'PUT',
      url: signedUpload().url,
      headers: signedUpload().headers,
      bytes: fixtureBytes,
      timeoutMs: plan.requestTimeoutMs,
    });
    expect(adapter.completeUpload).toHaveBeenNthCalledWith(1, assetId, {
      schemaVersion: 1,
      expectedStateVersion: 1,
    });
    expect(adapter.completeUpload).toHaveBeenNthCalledWith(2, assetId, {
      schemaVersion: 1,
      expectedStateVersion: 1,
    });
    expect(adapter.deleteAsset).toHaveBeenNthCalledWith(1, assetId, {
      schemaVersion: 1,
      expectedStateVersion: 2,
    });

    const serialized = JSON.stringify(evidence);
    for (const forbidden of [
      assetId,
      fixture.idempotencyKey,
      signedUpload().url,
      'private-signature',
      'private-upload-header',
      source.sha256,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('stops before creation when a public capability is enabled', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.verifyCapabilitiesDisabled).mockResolvedValueOnce(false);

    const evidence = await run(adapter);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.capabilitiesRemainedDisabled).toBe(false);
    expect(evidence.steps).toEqual([
      expect.objectContaining({
        id: 'capabilities_before',
        outcome: 'failed',
        failureCategory: 'capability_enabled',
      }),
    ]);
    expect(adapter.createUpload).not.toHaveBeenCalled();
  });

  it('captures created identity before rejecting an unsafe signed upload and cleans it', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.createUpload).mockResolvedValueOnce(
      createResult(assetId, 'other-upload.example.test'),
    );
    vi.mocked(adapter.getAsset).mockResolvedValueOnce(pendingAsset());

    const evidence = await run(adapter);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.cleanupAttempted).toBe(true);
    expect(evidence.cleanupSucceeded).toBe(true);
    expect(evidence.assetDeleted).toBe(true);
    expect(evidence.steps).toEqual([
      expect.objectContaining({ id: 'capabilities_before', outcome: 'passed' }),
      expect.objectContaining({
        id: 'create_upload',
        outcome: 'failed',
        failureCategory: 'invariant_failed',
      }),
      expect.objectContaining({
        id: 'cleanup_after_failure',
        outcome: 'passed',
      }),
    ]);
    expect(adapter.putSignedUpload).not.toHaveBeenCalled();
    expect(adapter.deleteAsset).toHaveBeenCalledWith(assetId, {
      schemaVersion: 1,
      expectedStateVersion: 1,
    });
  });

  it('rejects a create replay that changes asset identity and cleans the original asset', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.createUpload)
      .mockResolvedValueOnce(createResult(assetId))
      .mockResolvedValueOnce(createResult(otherAssetId));
    vi.mocked(adapter.getAsset).mockResolvedValueOnce(pendingAsset());

    const evidence = await run(adapter);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.replayVerified).toBe(false);
    expect(evidence.cleanupSucceeded).toBe(true);
    expect(evidence.steps).toEqual([
      expect.objectContaining({ id: 'capabilities_before', outcome: 'passed' }),
      expect.objectContaining({ id: 'create_upload', outcome: 'passed' }),
      expect.objectContaining({
        id: 'replay_create_upload',
        outcome: 'failed',
        failureCategory: 'invariant_failed',
      }),
      expect.objectContaining({
        id: 'cleanup_after_failure',
        outcome: 'passed',
      }),
    ]);
  });

  it('fails closed on a malformed provider response without retaining it', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.createUpload).mockResolvedValueOnce({
      asset: { providerSecret: 'do-not-retain' },
      upload: signedUpload(),
    });

    const evidence = await run(adapter);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.steps[1]).toMatchObject({
      id: 'create_upload',
      outcome: 'failed',
      failureCategory: 'invalid_response',
    });
    expect(JSON.stringify(evidence)).not.toContain('do-not-retain');
    expect(adapter.putSignedUpload).not.toHaveBeenCalled();
  });

  it('marks a post-flow capability regression after deleting the asset', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.verifyCapabilitiesDisabled)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const evidence = await run(adapter);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.assetDeleted).toBe(true);
    expect(evidence.replayVerified).toBe(true);
    expect(evidence.capabilitiesRemainedDisabled).toBe(false);
    expect(evidence.cleanupAttempted).toBe(false);
    expect(evidence.steps.at(-1)).toMatchObject({
      id: 'capabilities_after',
      outcome: 'failed',
      failureCategory: 'capability_enabled',
    });
  });

  it('records redacted upload and cleanup failures without leaking thrown details', async () => {
    const adapter = createAdapter();
    vi.mocked(adapter.putSignedUpload).mockRejectedValue(
      new Error('signed-url=private-provider-value'),
    );
    vi.mocked(adapter.getAsset).mockRejectedValue(
      new Error('object-key=private/quarantine/source'),
    );

    const evidence = await run(adapter);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.cleanupAttempted).toBe(true);
    expect(evidence.cleanupSucceeded).toBe(false);
    expect(evidence.steps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'signed_upload',
          outcome: 'failed',
          failureCategory: 'transport',
        }),
        expect.objectContaining({
          id: 'cleanup_after_failure',
          outcome: 'failed',
          failureCategory: 'transport',
        }),
      ]),
    );
    const serialized = JSON.stringify(evidence);
    expect(serialized).not.toContain('private-provider-value');
    expect(serialized).not.toContain('private/quarantine');
  });

  it('rejects non-synthetic fixture identity before calling the adapter', async () => {
    const adapter = createAdapter();

    await expect(
      run(adapter, {
        ...fixture,
        fixtureId: 'real-media-fixture-0001',
      }),
    ).rejects.toThrow('synthetic-namespace scoped');
    expect(adapter.verifyCapabilitiesDisabled).not.toHaveBeenCalled();
  });
});
