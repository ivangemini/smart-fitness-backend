import { z } from 'zod';

import type { StagingManagedMediaCleanupEvidence } from './staging-managed-media-cleanup-evidence.js';
import type { StagingManagedMediaDeliveryProcessingEvidence } from './staging-managed-media-delivery-processing.js';
import type { StagingManagedMediaDeliveryRecoveryEvidence } from './staging-managed-media-delivery-recovery.js';
import type { StagingManagedMediaModerationProcessingEvidence } from './staging-managed-media-moderation-processing.js';
import type { StagingManagedMediaModerationRecoveryEvidence } from './staging-managed-media-moderation-recovery.js';
import type { StagingManagedMediaUploadExpiryEvidence } from './staging-managed-media-upload-expiry.js';
import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

export const STAGING_MANAGED_MEDIA_WORKER_ORDER_EVIDENCE_VERSION =
  'smart-fitness.staging-managed-media-worker-order-evidence.v1' as const;

export type StagingManagedMediaWorkerOrderStepId =
  | 'capabilities_before'
  | 'upload_expiry'
  | 'cleanup'
  | 'delivery_recovery'
  | 'moderation_recovery'
  | 'moderation_processing'
  | 'delivery_processing'
  | 'capabilities_after';

export type StagingManagedMediaWorkerOrderAdapter = {
  verifyCapabilitiesDisabled(): Promise<boolean>;
  runExactOwnerUploadExpiry(): Promise<StagingManagedMediaUploadExpiryEvidence>;
  runExactOwnerCleanup(): Promise<StagingManagedMediaCleanupEvidence>;
  runExactOwnerDeliveryRecovery(): Promise<StagingManagedMediaDeliveryRecoveryEvidence>;
  runExactOwnerModerationRecovery(): Promise<StagingManagedMediaModerationRecoveryEvidence>;
  runExactOwnerModerationProcessing(): Promise<StagingManagedMediaModerationProcessingEvidence>;
  runExactOwnerDeliveryProcessing(): Promise<StagingManagedMediaDeliveryProcessingEvidence>;
};

export type StagingManagedMediaWorkerOrderEvidence = {
  schemaVersion: typeof STAGING_MANAGED_MEDIA_WORKER_ORDER_EVIDENCE_VERSION;
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_worker_order_composition';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: StagingManagedMediaWorkerOrderStepId;
  capabilitiesRemainedDisabled: boolean;
  recoveryFirstOrderVerified: boolean;
  uploadExpiryVerified: boolean;
  cleanupVerified: boolean;
  deliveryRecoveryVerified: boolean;
  moderationRecoveryVerified: boolean;
  moderationProcessingVerified: boolean;
  deliveryProcessingVerified: boolean;
  steps: Array<{
    id: StagingManagedMediaWorkerOrderStepId;
    outcome: 'passed' | 'failed' | 'not_run';
  }>;
};

export type StagingManagedMediaWorkerOrderInput = {
  plan: StagingSmokePlan;
  confirmation: string;
  adapter: StagingManagedMediaWorkerOrderAdapter;
  now?: () => Date;
};

export class StagingManagedMediaWorkerOrderError extends Error {
  constructor() {
    super('Staging managed-media worker order input is invalid');
    this.name = 'StagingManagedMediaWorkerOrderError';
  }
}

const uploadExpiryEvidenceSchema = z
  .object({
    schemaVersion: z.literal(
      'smart-fitness.staging-managed-media-upload-expiry-evidence.v1',
    ),
    scenario: z.literal('managed_media_upload_expiry'),
    outcome: z.literal('passed'),
    objectDeletionVerified: z.literal(true),
    terminalStateVerified: z.literal(true),
    replayVerified: z.literal(true),
  })
  .strict();

const cleanupEvidenceSchema = z
  .object({
    schemaVersion: z.literal(
      'smart-fitness.staging-managed-media-cleanup-evidence.v1',
    ),
    scenario: z.literal('managed_media_exact_owner_cleanup'),
    outcome: z.literal('passed'),
    deletedStateVerified: z.literal(true),
    privateOriginCleanupVerified: z.literal(true),
    deliveryCleanupVerified: z.literal(true),
    replayVerified: z.literal(true),
  })
  .strict();

const planEvidenceFields = {
  targetEnvironment: z.literal('staging'),
  changeId: z.string(),
  exactBackendSha: z.string(),
  apiHostname: z.string(),
  syntheticFixtureNamespace: z.string(),
  outcome: z.literal('passed'),
  capabilitiesRemainedDisabled: z.literal(true),
} as const;

const deliveryRecoveryEvidenceSchema = z
  .object({
    ...planEvidenceFields,
    schemaVersion: z.literal(
      'smart-fitness.staging-managed-media-delivery-recovery-evidence.v1',
    ),
    scenario: z.literal('managed_media_delivery_recovery'),
    immutablePrefixCleanupVerified: z.literal(true),
    recoveryVerified: z.literal(true),
    replayVerified: z.literal(true),
    ownerReadVerified: z.literal(true),
  })
  .passthrough();

const moderationRecoveryEvidenceSchema = z
  .object({
    ...planEvidenceFields,
    schemaVersion: z.literal(
      'smart-fitness.staging-managed-media-moderation-recovery-evidence.v1',
    ),
    scenario: z.literal('managed_media_moderation_recovery'),
    recoveryVerified: z.literal(true),
    replayVerified: z.literal(true),
    ownerReadVerified: z.literal(true),
  })
  .passthrough();

const moderationProcessingEvidenceSchema = z
  .object({
    ...planEvidenceFields,
    schemaVersion: z.literal(
      'smart-fitness.staging-managed-media-moderation-processing-evidence.v1',
    ),
    scenario: z.literal('managed_media_moderation_processing'),
    processingVerified: z.literal(true),
    replayVerified: z.literal(true),
    ownerReadVerified: z.literal(true),
    decision: z.literal('allow'),
  })
  .passthrough();

const deliveryProcessingEvidenceSchema = z
  .object({
    ...planEvidenceFields,
    schemaVersion: z.literal(
      'smart-fitness.staging-managed-media-delivery-processing-evidence.v1',
    ),
    scenario: z.literal('managed_media_delivery_processing'),
    processingVerified: z.literal(true),
    descriptorVerified: z.literal(true),
    replayVerified: z.literal(true),
    ownerReadVerified: z.literal(true),
    variantCount: z.literal(4),
  })
  .passthrough();

const createSteps = (): StagingManagedMediaWorkerOrderEvidence['steps'] => [
  { id: 'capabilities_before', outcome: 'not_run' },
  { id: 'upload_expiry', outcome: 'not_run' },
  { id: 'cleanup', outcome: 'not_run' },
  { id: 'delivery_recovery', outcome: 'not_run' },
  { id: 'moderation_recovery', outcome: 'not_run' },
  { id: 'moderation_processing', outcome: 'not_run' },
  { id: 'delivery_processing', outcome: 'not_run' },
  { id: 'capabilities_after', outcome: 'not_run' },
];

const assertPlanEvidence = (
  evidence: {
    changeId: string;
    exactBackendSha: string;
    apiHostname: string;
    syntheticFixtureNamespace: string;
  },
  plan: StagingSmokePlan,
): void => {
  if (
    evidence.changeId !== plan.changeId ||
    evidence.exactBackendSha !== plan.exactBackendSha ||
    evidence.apiHostname !== plan.allowedHostname ||
    evidence.syntheticFixtureNamespace !== plan.syntheticFixtureNamespace
  ) {
    throw new Error('Managed-media operation evidence does not match the plan');
  }
};

export const runStagingManagedMediaWorkerOrderComposition = async ({
  plan: rawPlan,
  confirmation,
  adapter,
  now = () => new Date(),
}: StagingManagedMediaWorkerOrderInput): Promise<StagingManagedMediaWorkerOrderEvidence> => {
  let plan: StagingSmokePlan;
  try {
    plan = parseStagingSmokePlan(rawPlan);
    if (confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
  } catch {
    throw new StagingManagedMediaWorkerOrderError();
  }

  const startedAt = now().toISOString();
  const steps = createSteps();
  let failureStage: StagingManagedMediaWorkerOrderStepId | undefined;
  let capabilitiesBefore = false;
  let capabilitiesAfter = false;
  let uploadExpiryVerified = false;
  let cleanupVerified = false;
  let deliveryRecoveryVerified = false;
  let moderationRecoveryVerified = false;
  let moderationProcessingVerified = false;
  let deliveryProcessingVerified = false;

  try {
    capabilitiesBefore = await adapter.verifyCapabilitiesDisabled();
    steps[0]!.outcome = capabilitiesBefore ? 'passed' : 'failed';
    if (!capabilitiesBefore) failureStage = 'capabilities_before';
  } catch {
    steps[0]!.outcome = 'failed';
    failureStage = 'capabilities_before';
  }

  if (!failureStage) {
    try {
      uploadExpiryEvidenceSchema.parse(
        await adapter.runExactOwnerUploadExpiry(),
      );
      uploadExpiryVerified = true;
      steps[1]!.outcome = 'passed';
    } catch {
      steps[1]!.outcome = 'failed';
      failureStage = 'upload_expiry';
    }
  }

  if (!failureStage) {
    try {
      cleanupEvidenceSchema.parse(await adapter.runExactOwnerCleanup());
      cleanupVerified = true;
      steps[2]!.outcome = 'passed';
    } catch {
      steps[2]!.outcome = 'failed';
      failureStage = 'cleanup';
    }
  }

  if (!failureStage) {
    try {
      const evidence = deliveryRecoveryEvidenceSchema.parse(
        await adapter.runExactOwnerDeliveryRecovery(),
      );
      assertPlanEvidence(evidence, plan);
      deliveryRecoveryVerified = true;
      steps[3]!.outcome = 'passed';
    } catch {
      steps[3]!.outcome = 'failed';
      failureStage = 'delivery_recovery';
    }
  }

  if (!failureStage) {
    try {
      const evidence = moderationRecoveryEvidenceSchema.parse(
        await adapter.runExactOwnerModerationRecovery(),
      );
      assertPlanEvidence(evidence, plan);
      moderationRecoveryVerified = true;
      steps[4]!.outcome = 'passed';
    } catch {
      steps[4]!.outcome = 'failed';
      failureStage = 'moderation_recovery';
    }
  }

  if (!failureStage) {
    try {
      const evidence = moderationProcessingEvidenceSchema.parse(
        await adapter.runExactOwnerModerationProcessing(),
      );
      assertPlanEvidence(evidence, plan);
      moderationProcessingVerified = true;
      steps[5]!.outcome = 'passed';
    } catch {
      steps[5]!.outcome = 'failed';
      failureStage = 'moderation_processing';
    }
  }

  if (!failureStage) {
    try {
      const evidence = deliveryProcessingEvidenceSchema.parse(
        await adapter.runExactOwnerDeliveryProcessing(),
      );
      assertPlanEvidence(evidence, plan);
      deliveryProcessingVerified = true;
      steps[6]!.outcome = 'passed';
    } catch {
      steps[6]!.outcome = 'failed';
      failureStage = 'delivery_processing';
    }
  }

  if (capabilitiesBefore) {
    try {
      capabilitiesAfter = await adapter.verifyCapabilitiesDisabled();
      steps[7]!.outcome = capabilitiesAfter ? 'passed' : 'failed';
      if (!capabilitiesAfter && !failureStage) {
        failureStage = 'capabilities_after';
      }
    } catch {
      steps[7]!.outcome = 'failed';
      if (!failureStage) failureStage = 'capabilities_after';
    }
  }

  const recoveryFirstOrderVerified =
    uploadExpiryVerified &&
    cleanupVerified &&
    deliveryRecoveryVerified &&
    moderationRecoveryVerified &&
    moderationProcessingVerified &&
    deliveryProcessingVerified;
  const passed =
    !failureStage &&
    capabilitiesBefore &&
    capabilitiesAfter &&
    recoveryFirstOrderVerified;

  return {
    schemaVersion: STAGING_MANAGED_MEDIA_WORKER_ORDER_EVIDENCE_VERSION,
    targetEnvironment: 'staging',
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: plan.allowedHostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_worker_order_composition',
    startedAt,
    completedAt: now().toISOString(),
    outcome: passed ? 'passed' : 'failed',
    ...(failureStage ? { failureStage } : {}),
    capabilitiesRemainedDisabled: capabilitiesBefore && capabilitiesAfter,
    recoveryFirstOrderVerified,
    uploadExpiryVerified,
    cleanupVerified,
    deliveryRecoveryVerified,
    moderationRecoveryVerified,
    moderationProcessingVerified,
    deliveryProcessingVerified,
    steps,
  };
};
