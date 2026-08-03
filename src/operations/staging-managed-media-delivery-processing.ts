import { z } from 'zod';

import {
  socialMediaOwnerAssetDtoSchema,
  type SocialMediaOwnerAssetDto,
} from '../modules/social-media/upload-contracts.js';
import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

export const STAGING_MANAGED_MEDIA_DELIVERY_PROCESSING_EVIDENCE_VERSION =
  'smart-fitness.staging-managed-media-delivery-processing-evidence.v1' as const;

export type StagingManagedMediaDeliveryProcessingStepId =
  | 'capabilities_before'
  | 'process_owned_asset'
  | 'replay_owned_asset'
  | 'read_owned_asset'
  | 'capabilities_after';

export type StagingManagedMediaDeliveryProcessingLease = {
  assetId: string;
  assetType: 'avatar' | 'workout_post_image';
  stateVersion: number;
};

export type StagingManagedMediaDeliveryProcessingEvidence = {
  schemaVersion: typeof STAGING_MANAGED_MEDIA_DELIVERY_PROCESSING_EVIDENCE_VERSION;
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_delivery_processing';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: StagingManagedMediaDeliveryProcessingStepId;
  capabilitiesRemainedDisabled: boolean;
  processingVerified: boolean;
  descriptorVerified: boolean;
  replayVerified: boolean;
  ownerReadVerified: boolean;
  variantCount: number;
  steps: Array<{
    id: StagingManagedMediaDeliveryProcessingStepId;
    outcome: 'passed' | 'failed' | 'not_run';
  }>;
};

export type StagingManagedMediaDeliveryProcessingAdapter = {
  verifyCapabilitiesDisabled(): Promise<boolean>;
  processOwnedAsset(ownerId: string, assetId: string): Promise<unknown>;
  getOwnedAsset(ownerId: string, assetId: string): Promise<unknown>;
};

export type StagingManagedMediaDeliveryProcessingInput = {
  plan: StagingSmokePlan;
  confirmation: string;
  syntheticOwnerId: string;
  lease: StagingManagedMediaDeliveryProcessingLease;
  adapter: StagingManagedMediaDeliveryProcessingAdapter;
  now?: () => Date;
};

export class StagingManagedMediaDeliveryProcessingError extends Error {
  constructor() {
    super('Staging managed-media delivery processing input is invalid');
    this.name = 'StagingManagedMediaDeliveryProcessingError';
  }
}

const leaseSchema = z
  .object({
    assetId: z.string().uuid(),
    assetType: z.enum(['avatar', 'workout_post_image']),
    stateVersion: z.number().int().positive(),
  })
  .strict();

const expectedVariantCount = (
  assetType: StagingManagedMediaDeliveryProcessingLease['assetType'],
): number => (assetType === 'avatar' ? 4 : 4);

const parseDeliveredAsset = (
  response: unknown,
  lease: StagingManagedMediaDeliveryProcessingLease,
): SocialMediaOwnerAssetDto => {
  const asset = socialMediaOwnerAssetDtoSchema.parse(response);
  const descriptor = asset.publicDescriptor;
  if (
    asset.assetId !== lease.assetId ||
    asset.assetType !== lease.assetType ||
    asset.state !== 'approved' ||
    asset.stateReasonCode !== null ||
    asset.stateVersion <= lease.stateVersion ||
    asset.source === null ||
    asset.moderation?.decision !== 'allow' ||
    descriptor === null ||
    descriptor.assetId !== lease.assetId ||
    descriptor.assetType !== lease.assetType ||
    Object.keys(descriptor.variants).length !==
      expectedVariantCount(lease.assetType) ||
    asset.deletedAt !== null ||
    asset.quarantinedAt === null
  ) {
    throw new Error('Delivered media asset invariant failed');
  }
  return asset;
};

const sameDeliveredAsset = (
  left: SocialMediaOwnerAssetDto,
  right: SocialMediaOwnerAssetDto,
): boolean => JSON.stringify(left) === JSON.stringify(right);

const createSteps =
  (): StagingManagedMediaDeliveryProcessingEvidence['steps'] => [
    { id: 'capabilities_before', outcome: 'not_run' },
    { id: 'process_owned_asset', outcome: 'not_run' },
    { id: 'replay_owned_asset', outcome: 'not_run' },
    { id: 'read_owned_asset', outcome: 'not_run' },
    { id: 'capabilities_after', outcome: 'not_run' },
  ];

export const runStagingManagedMediaDeliveryProcessing = async ({
  plan: rawPlan,
  confirmation,
  syntheticOwnerId: rawOwnerId,
  lease: rawLease,
  adapter,
  now = () => new Date(),
}: StagingManagedMediaDeliveryProcessingInput): Promise<StagingManagedMediaDeliveryProcessingEvidence> => {
  let plan: StagingSmokePlan;
  let syntheticOwnerId: string;
  let lease: StagingManagedMediaDeliveryProcessingLease;
  try {
    plan = parseStagingSmokePlan(rawPlan);
    syntheticOwnerId = z.string().uuid().parse(rawOwnerId);
    lease = Object.freeze(leaseSchema.parse(rawLease));
    if (confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
  } catch {
    throw new StagingManagedMediaDeliveryProcessingError();
  }

  const startedAt = now().toISOString();
  const steps = createSteps();
  let failureStage: StagingManagedMediaDeliveryProcessingStepId | undefined;
  let capabilitiesBefore = false;
  let capabilitiesAfter = false;
  let processingVerified = false;
  let descriptorVerified = false;
  let replayVerified = false;
  let ownerReadVerified = false;
  let variantCount = 0;
  let delivered: SocialMediaOwnerAssetDto | undefined;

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
      delivered = parseDeliveredAsset(
        await adapter.processOwnedAsset(syntheticOwnerId, lease.assetId),
        lease,
      );
      processingVerified = true;
      descriptorVerified = true;
      variantCount = Object.keys(delivered.publicDescriptor!.variants).length;
      steps[1]!.outcome = 'passed';
    } catch {
      steps[1]!.outcome = 'failed';
      failureStage = 'process_owned_asset';
    }
  }

  if (!failureStage && delivered) {
    try {
      const replay = parseDeliveredAsset(
        await adapter.processOwnedAsset(syntheticOwnerId, lease.assetId),
        lease,
      );
      replayVerified = sameDeliveredAsset(delivered, replay);
      steps[2]!.outcome = replayVerified ? 'passed' : 'failed';
      if (!replayVerified) failureStage = 'replay_owned_asset';
    } catch {
      steps[2]!.outcome = 'failed';
      failureStage = 'replay_owned_asset';
    }
  }

  if (!failureStage && delivered) {
    try {
      const owned = parseDeliveredAsset(
        await adapter.getOwnedAsset(syntheticOwnerId, lease.assetId),
        lease,
      );
      ownerReadVerified = sameDeliveredAsset(delivered, owned);
      steps[3]!.outcome = ownerReadVerified ? 'passed' : 'failed';
      if (!ownerReadVerified) failureStage = 'read_owned_asset';
    } catch {
      steps[3]!.outcome = 'failed';
      failureStage = 'read_owned_asset';
    }
  }

  if (capabilitiesBefore) {
    try {
      capabilitiesAfter = await adapter.verifyCapabilitiesDisabled();
      steps[4]!.outcome = capabilitiesAfter ? 'passed' : 'failed';
      if (!capabilitiesAfter && !failureStage) {
        failureStage = 'capabilities_after';
      }
    } catch {
      steps[4]!.outcome = 'failed';
      if (!failureStage) failureStage = 'capabilities_after';
    }
  }

  const passed =
    !failureStage &&
    capabilitiesBefore &&
    capabilitiesAfter &&
    processingVerified &&
    descriptorVerified &&
    replayVerified &&
    ownerReadVerified;

  return {
    schemaVersion: STAGING_MANAGED_MEDIA_DELIVERY_PROCESSING_EVIDENCE_VERSION,
    targetEnvironment: 'staging',
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: plan.allowedHostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_delivery_processing',
    startedAt,
    completedAt: now().toISOString(),
    outcome: passed ? 'passed' : 'failed',
    ...(failureStage ? { failureStage } : {}),
    capabilitiesRemainedDisabled: capabilitiesBefore && capabilitiesAfter,
    processingVerified,
    descriptorVerified,
    replayVerified,
    ownerReadVerified,
    variantCount,
    steps,
  };
};
