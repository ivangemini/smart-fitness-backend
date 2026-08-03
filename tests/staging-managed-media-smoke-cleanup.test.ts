import { describe, expect, it, vi } from 'vitest';

import {
  runStagingManagedMediaSmokeScenario,
  type StagingManagedMediaSmokeAdapter,
} from '../src/operations/staging-managed-media-smoke-scenario.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const fixtureNamespace = 'synthetic-cleanup-regression';
const assetId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const timestamp = '2026-08-03T10:00:00.000Z';
const bytes = new Uint8Array([137, 80, 78, 71]);

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'cleanup-regression',
  exactBackendSha: 'd'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: fixtureNamespace,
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

const baseAsset = {
  schemaVersion: 1 as const,
  assetId,
  assetType: 'avatar' as const,
  stateVersion: 1,
  uploadExpiresAt: '2026-08-03T10:10:00.000Z',
  declaredMediaType: 'image/png' as const,
  declaredByteSize: bytes.byteLength,
  source: null,
  moderation: null,
  publicDescriptor: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  quarantinedAt: null,
  deletedAt: null,
};

const invalidCreatedAsset = {
  ...baseAsset,
  state: 'failed' as const,
  stateReasonCode: 'validation_failed' as const,
  failedAt: timestamp,
};

const deletedAsset = {
  ...baseAsset,
  state: 'deleted' as const,
  stateVersion: 2,
  stateReasonCode: 'user_deleted' as const,
  failedAt: null,
  deletedAt: '2026-08-03T10:00:01.000Z',
  updatedAt: '2026-08-03T10:00:01.000Z',
};

describe('staging managed-media cleanup regression', () => {
  it('retains strict create identity before lifecycle invariants and cleans it', async () => {
    const adapter: StagingManagedMediaSmokeAdapter = {
      verifyCapabilitiesDisabled: vi.fn().mockResolvedValue(true),
      createUpload: vi.fn().mockResolvedValue({
        asset: invalidCreatedAsset,
        upload: {
          schemaVersion: 1,
          method: 'PUT',
          url: 'https://signed-upload.example.test/source?signature=private',
          headers: {
            'content-type': 'image/png',
            'content-length': String(bytes.byteLength),
          },
          expiresAt: '2026-08-03T10:10:00.000Z',
        },
      }),
      putSignedUpload: vi.fn(),
      completeUpload: vi.fn(),
      getAsset: vi.fn().mockResolvedValue(invalidCreatedAsset),
      deleteAsset: vi.fn().mockResolvedValue(deletedAsset),
    };

    const evidence = await runStagingManagedMediaSmokeScenario({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      fixture: {
        fixtureId: `${fixtureNamespace}-media-1`,
        idempotencyKey: `${fixtureNamespace}-idempotency-1`,
        assetType: 'avatar',
        mediaType: 'image/png',
        bytes,
        allowedUploadHostname: 'signed-upload.example.test',
      },
      adapter,
      now: () => new Date(timestamp),
    });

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
    expect(adapter.getAsset).toHaveBeenCalledWith(assetId);
    expect(adapter.deleteAsset).toHaveBeenCalledWith(assetId, {
      schemaVersion: 1,
      expectedStateVersion: 1,
    });
    expect(adapter.putSignedUpload).not.toHaveBeenCalled();
    expect(JSON.stringify(evidence)).not.toContain(assetId);
    expect(JSON.stringify(evidence)).not.toContain('signature=private');
  });
});
