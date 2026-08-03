import { describe, expect, it, vi } from 'vitest';

import {
  createStagingManagedMediaQuarantineLeaseProvider,
  type StagingManagedMediaQuarantineLease,
} from '../src/operations/staging-managed-media-quarantine-lease.js';
import type { StagingManagedMediaSmokeAdapter } from '../src/operations/staging-managed-media-smoke-contracts.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const fixtureNamespace = 'synthetic-quarantine-lease';
const assetId = '11111111-1111-4111-8111-111111111111';
const timestamp = '2026-08-03T10:00:00.000Z';
const uploadExpiry = '2026-08-03T10:10:00.000Z';
const fixtureBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'quarantine-lease-2026-08-03',
  exactBackendSha: 'a'.repeat(40),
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

const fixture = {
  fixtureId: `${fixtureNamespace}-avatar-1`,
  idempotencyKey: `${fixtureNamespace}-avatar-idempotency-1`,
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
};

const source = {
  validationVersion: 1 as const,
  mediaType: 'image/png' as const,
  byteSize: fixtureBytes.byteLength,
  width: 2,
  height: 2,
  pixelCount: 4,
  sha256: 'd'.repeat(64),
};

const quarantinedAsset = {
  ...pendingAsset,
  state: 'quarantined' as const,
  stateVersion: 2,
  source,
  updatedAt: '2026-08-03T10:00:01.000Z',
  quarantinedAt: '2026-08-03T10:00:01.000Z',
};

const deletedAsset = {
  ...quarantinedAsset,
  state: 'deleted' as const,
  stateVersion: 3,
  stateReasonCode: 'user_deleted' as const,
  updatedAt: '2026-08-03T10:00:02.000Z',
  deletedAt: '2026-08-03T10:00:02.000Z',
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
    expiresAt: uploadExpiry,
  },
};

const createAdapter = (events: string[]): StagingManagedMediaSmokeAdapter => ({
  verifyCapabilitiesDisabled: vi.fn(async () => {
    events.push('capabilities');
    return true;
  }),
  createUpload: vi.fn(async () => {
    events.push('create');
    return createResult;
  }),
  putSignedUpload: vi.fn(async () => {
    events.push('put');
  }),
  completeUpload: vi.fn(async () => {
    events.push('complete');
    return quarantinedAsset;
  }),
  getAsset: vi.fn(async () => {
    events.push('get');
    return quarantinedAsset;
  }),
  deleteAsset: vi.fn(async () => {
    events.push('delete');
    return deletedAsset;
  }),
});

const run = <T>(
  adapter: StagingManagedMediaSmokeAdapter,
  useAsset: (lease: StagingManagedMediaQuarantineLease) => Promise<T>,
) =>
  createStagingManagedMediaQuarantineLeaseProvider({
    adapter,
    now: () => new Date(timestamp),
  }).withQuarantinedAsset(
    {
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      fixture,
    },
    useAsset,
  );

describe('staging managed-media quarantine lease', () => {
  it('exposes only the validated quarantined asset immediately before deletion', async () => {
    const events: string[] = [];
    const adapter = createAdapter(events);

    const result = await run(adapter, async (lease) => {
      events.push('callback');
      expect(lease).toEqual({
        assetId,
        assetType: 'avatar',
        stateVersion: 2,
      });
      expect(Object.keys(lease)).toEqual([
        'assetId',
        'assetType',
        'stateVersion',
      ]);
      expect(Object.isFrozen(lease)).toBe(true);
      return { scenario: 'moderation_processing', outcome: 'passed' as const };
    });

    expect(result.media.outcome).toBe('passed');
    expect(result.media.assetDeleted).toBe(true);
    expect(result.callback).toEqual({ started: true, outcome: 'passed' });
    expect(result.result).toEqual({
      scenario: 'moderation_processing',
      outcome: 'passed',
    });
    expect(events.indexOf('callback')).toBeGreaterThan(events.indexOf('get'));
    expect(events.indexOf('callback')).toBeLessThan(events.indexOf('delete'));

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(assetId);
    expect(serialized).not.toContain(source.sha256);
    expect(serialized).not.toContain(createResult.upload.url);
  });

  it('still deletes the asset when the callback fails and redacts the error', async () => {
    const events: string[] = [];
    const adapter = createAdapter(events);
    const callbackSecret = `provider-token=${'x'.repeat(64)}`;

    const result = await run(adapter, async () => {
      throw new Error(callbackSecret);
    });

    expect(result.media.outcome).toBe('passed');
    expect(result.media.assetDeleted).toBe(true);
    expect(result.callback).toEqual({ started: true, outcome: 'failed' });
    expect(result).not.toHaveProperty('result');
    expect(adapter.deleteAsset).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(result)).not.toContain(callbackSecret);
  });

  it('does not start the callback before the core validates quarantine', async () => {
    const events: string[] = [];
    const adapter = createAdapter(events);
    vi.mocked(adapter.getAsset).mockResolvedValueOnce({
      ...quarantinedAsset,
      stateVersion: 99,
    });
    const callback = vi.fn(async () => ({ shouldNotRun: true }));

    const result = await run(adapter, callback);

    expect(result.media.outcome).toBe('failed');
    expect(result.callback).toEqual({ started: false, outcome: 'not_run' });
    expect(callback).not.toHaveBeenCalled();
    expect(result.media.cleanupAttempted).toBe(true);
  });

  it('preserves callback output but reports failed media cleanup separately', async () => {
    const events: string[] = [];
    const adapter = createAdapter(events);
    vi.mocked(adapter.deleteAsset)
      .mockRejectedValueOnce(new Error('bounded deletion failure'))
      .mockResolvedValueOnce(deletedAsset);

    const result = await run(adapter, async () => ({ safeResult: true }));

    expect(result.callback).toEqual({ started: true, outcome: 'passed' });
    expect(result.result).toEqual({ safeResult: true });
    expect(result.media.outcome).toBe('failed');
    expect(result.media.cleanupAttempted).toBe(true);
    expect(result.media.cleanupSucceeded).toBe(true);
    expect(result.media.assetDeleted).toBe(true);
  });
});
