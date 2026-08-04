import { describe, expect, it, vi } from 'vitest';

import type { StagingManagedMediaCleanupEvidence } from '../src/operations/staging-managed-media-cleanup-evidence.js';
import type { StagingManagedMediaDeliveryProcessingEvidence } from '../src/operations/staging-managed-media-delivery-processing.js';
import type { StagingManagedMediaDeliveryRecoveryEvidence } from '../src/operations/staging-managed-media-delivery-recovery.js';
import type { StagingManagedMediaModerationProcessingEvidence } from '../src/operations/staging-managed-media-moderation-processing.js';
import type { StagingManagedMediaModerationRecoveryEvidence } from '../src/operations/staging-managed-media-moderation-recovery.js';
import type { StagingManagedMediaUploadExpiryEvidence } from '../src/operations/staging-managed-media-upload-expiry.js';
import {
  runStagingManagedMediaWorkerOrderComposition,
  StagingManagedMediaWorkerOrderError,
  type StagingManagedMediaWorkerOrderAdapter,
} from '../src/operations/staging-managed-media-worker-order-composition.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'worker-order-2026-08-04',
  exactBackendSha: 'a'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: 'synthetic-worker-order',
  requestTimeoutMs: 5_000,
  maxSteps: 1,
  capabilitiesMustRemainDisabled: true,
  steps: [
    {
      id: 'capabilities',
      method: 'GET',
      path: '/v1/capabilities',
      expectedStatuses: [200],
      verification: 'capabilities_disabled',
    },
  ],
};

const startedAt = '2026-08-04T06:00:00.000Z';
const completedAt = '2026-08-04T06:00:01.000Z';
const planEvidence = {
  targetEnvironment: 'staging' as const,
  changeId: plan.changeId,
  exactBackendSha: plan.exactBackendSha,
  apiHostname: plan.allowedHostname,
  syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
  startedAt,
  completedAt,
  outcome: 'passed' as const,
  capabilitiesRemainedDisabled: true,
};

const uploadExpiryEvidence: StagingManagedMediaUploadExpiryEvidence = {
  schemaVersion:
    'smart-fitness.staging-managed-media-upload-expiry-evidence.v1',
  scenario: 'managed_media_upload_expiry',
  outcome: 'passed',
  objectDeletionVerified: true,
  terminalStateVerified: true,
  replayVerified: true,
};

const cleanupEvidence: StagingManagedMediaCleanupEvidence = {
  schemaVersion: 'smart-fitness.staging-managed-media-cleanup-evidence.v1',
  scenario: 'managed_media_exact_owner_cleanup',
  outcome: 'passed',
  deletedStateVerified: true,
  privateOriginCleanupVerified: true,
  deliveryCleanupVerified: true,
  replayVerified: true,
};

const deliveryRecoveryEvidence: StagingManagedMediaDeliveryRecoveryEvidence = {
  ...planEvidence,
  schemaVersion:
    'smart-fitness.staging-managed-media-delivery-recovery-evidence.v1',
  scenario: 'managed_media_delivery_recovery',
  immutablePrefixCleanupVerified: true,
  recoveryVerified: true,
  replayVerified: true,
  ownerReadVerified: true,
  steps: [],
};

const moderationRecoveryEvidence: StagingManagedMediaModerationRecoveryEvidence =
  {
    ...planEvidence,
    schemaVersion:
      'smart-fitness.staging-managed-media-moderation-recovery-evidence.v1',
    scenario: 'managed_media_moderation_recovery',
    recoveryVerified: true,
    replayVerified: true,
    ownerReadVerified: true,
    steps: [],
  };

const moderationProcessingEvidence: StagingManagedMediaModerationProcessingEvidence =
  {
    ...planEvidence,
    schemaVersion:
      'smart-fitness.staging-managed-media-moderation-processing-evidence.v1',
    scenario: 'managed_media_moderation_processing',
    processingVerified: true,
    replayVerified: true,
    ownerReadVerified: true,
    decision: 'allow',
    steps: [],
  };

const deliveryProcessingEvidence: StagingManagedMediaDeliveryProcessingEvidence =
  {
    ...planEvidence,
    schemaVersion:
      'smart-fitness.staging-managed-media-delivery-processing-evidence.v1',
    scenario: 'managed_media_delivery_processing',
    processingVerified: true,
    descriptorVerified: true,
    replayVerified: true,
    ownerReadVerified: true,
    variantCount: 4,
    steps: [],
  };

const createAdapter = (): StagingManagedMediaWorkerOrderAdapter => ({
  verifyCapabilitiesDisabled: vi.fn(async () => true),
  runExactOwnerUploadExpiry: vi.fn(async () => uploadExpiryEvidence),
  runExactOwnerCleanup: vi.fn(async () => cleanupEvidence),
  runExactOwnerDeliveryRecovery: vi.fn(async () => deliveryRecoveryEvidence),
  runExactOwnerModerationRecovery: vi.fn(
    async () => moderationRecoveryEvidence,
  ),
  runExactOwnerModerationProcessing: vi.fn(
    async () => moderationProcessingEvidence,
  ),
  runExactOwnerDeliveryProcessing: vi.fn(
    async () => deliveryProcessingEvidence,
  ),
});

const run = (
  adapter: StagingManagedMediaWorkerOrderAdapter,
  confirmation = stagingSmokeConfirmation(plan),
) => {
  const times = [
    new Date('2026-08-04T06:10:00.000Z'),
    new Date('2026-08-04T06:10:01.000Z'),
  ];
  return runStagingManagedMediaWorkerOrderComposition({
    plan,
    confirmation,
    adapter,
    now: () => times.shift()!,
  });
};

describe('staging managed-media worker order composition', () => {
  it('runs the recovery-first order and emits aggregate evidence', async () => {
    const calls: string[] = [];
    const adapter = createAdapter();
    let capabilityCheck = 0;
    adapter.verifyCapabilitiesDisabled = vi.fn(async () => {
      calls.push(
        capabilityCheck++ === 0 ? 'capabilities_before' : 'capabilities_after',
      );
      return true;
    });
    adapter.runExactOwnerUploadExpiry = vi.fn(async () => {
      calls.push('upload_expiry');
      return uploadExpiryEvidence;
    });
    adapter.runExactOwnerCleanup = vi.fn(async () => {
      calls.push('cleanup');
      return cleanupEvidence;
    });
    adapter.runExactOwnerDeliveryRecovery = vi.fn(async () => {
      calls.push('delivery_recovery');
      return deliveryRecoveryEvidence;
    });
    adapter.runExactOwnerModerationRecovery = vi.fn(async () => {
      calls.push('moderation_recovery');
      return moderationRecoveryEvidence;
    });
    adapter.runExactOwnerModerationProcessing = vi.fn(async () => {
      calls.push('moderation_processing');
      return moderationProcessingEvidence;
    });
    adapter.runExactOwnerDeliveryProcessing = vi.fn(async () => {
      calls.push('delivery_processing');
      return deliveryProcessingEvidence;
    });

    await expect(run(adapter)).resolves.toMatchObject({
      outcome: 'passed',
      capabilitiesRemainedDisabled: true,
      recoveryFirstOrderVerified: true,
      uploadExpiryVerified: true,
      cleanupVerified: true,
      deliveryRecoveryVerified: true,
      moderationRecoveryVerified: true,
      moderationProcessingVerified: true,
      deliveryProcessingVerified: true,
    });
    expect(calls).toEqual([
      'capabilities_before',
      'upload_expiry',
      'cleanup',
      'delivery_recovery',
      'moderation_recovery',
      'moderation_processing',
      'delivery_processing',
      'capabilities_after',
    ]);
  });

  it('stops after upload expiry failure and redacts the raw error', async () => {
    const adapter = createAdapter();
    adapter.runExactOwnerUploadExpiry = vi.fn(async () => {
      throw new Error('secret-provider-sentinel');
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'upload_expiry',
      uploadExpiryVerified: false,
      recoveryFirstOrderVerified: false,
      capabilitiesRemainedDisabled: true,
    });
    expect(adapter.runExactOwnerCleanup).not.toHaveBeenCalled();
    expect(adapter.runExactOwnerDeliveryRecovery).not.toHaveBeenCalled();
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(evidence)).not.toContain('secret-provider-sentinel');
  });

  it('rejects plan-mismatched recovery evidence', async () => {
    const adapter = createAdapter();
    adapter.runExactOwnerDeliveryRecovery = vi.fn(async () => ({
      ...deliveryRecoveryEvidence,
      exactBackendSha: 'b'.repeat(40),
    }));

    await expect(run(adapter)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'delivery_recovery',
      deliveryRecoveryVerified: false,
    });
    expect(adapter.runExactOwnerModerationRecovery).not.toHaveBeenCalled();
  });

  it('requires moderation allow before derivative delivery processing', async () => {
    const adapter = createAdapter();
    adapter.runExactOwnerModerationProcessing = vi.fn(async () => ({
      ...moderationProcessingEvidence,
      decision: 'review_required',
    }));

    await expect(run(adapter)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'moderation_processing',
      moderationProcessingVerified: false,
      deliveryProcessingVerified: false,
    });
    expect(adapter.runExactOwnerDeliveryProcessing).not.toHaveBeenCalled();
  });

  it('fails closed when capabilities change after the ordered work', async () => {
    const adapter = createAdapter();
    adapter.verifyCapabilitiesDisabled = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    await expect(run(adapter)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'capabilities_after',
      capabilitiesRemainedDisabled: false,
      recoveryFirstOrderVerified: true,
    });
  });

  it('rejects an invalid confirmation before any operation runs', async () => {
    const adapter = createAdapter();

    await expect(
      run(adapter, 'STAGING:wrong:confirmation'),
    ).rejects.toBeInstanceOf(StagingManagedMediaWorkerOrderError);
    expect(adapter.verifyCapabilitiesDisabled).not.toHaveBeenCalled();
    expect(adapter.runExactOwnerUploadExpiry).not.toHaveBeenCalled();
  });
});
