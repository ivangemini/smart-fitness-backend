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

export const STAGING_MANAGED_MEDIA_DELIVERY_RECOVERY_EVIDENCE_VERSION =
  'smart-fitness.staging-managed-media-delivery-recovery-evidence.v1' as const;

export type StagingManagedMediaDeliveryRecoveryStepId =
  | 'capabilities_before'
  | 'recover_owned_asset'
  | 'replay_owned_asset'
  | 'read_owned_asset'
  | 'capabilities_after';

export type StagingManagedMediaExpiredDeliveryLease = {
  assetId: string;
  assetType: 'avatar' | 'workout_post_image';
  stateVersion: number;
};

export type StagingManagedMediaDeliveryRecoveryEvidence = {
  schemaVersion: typeof STAGING_MANAGED_MEDIA_DELIVERY_RECOVERY_EVIDENCE_VERSION;
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_delivery_recovery';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: StagingManagedMediaDeliveryRecoveryStepId;
  capabilitiesRemainedDisabled: boolean;
  immutablePrefixCleanupVerified: boolean;
  recoveryVerified: boolean;
  replayVerified: boolean;
  ownerReadVerified: boolean;
  steps: Array<{
    id: StagingManagedMediaDeliveryRecoveryStepId;
    outcome: 'passed' | 'failed' | 'not_run';
  }>;
};

export type StagingManagedMediaDeliveryRecoveryAdapter = {
  verifyCapabilitiesDisabled(): Promise<boolean>;
  recoverExpiredOwnedAsset(ownerId: string, assetId: string): Promise<unknown>;
  getOwnedAsset(ownerId: string, assetId: string): Promise<unknown>;
};

export type StagingManagedMediaDeliveryRecoveryInput = {
  plan: StagingSmokePlan;
  confirmation: string;
  syntheticOwnerId: string;
  lease: StagingManagedMediaExpiredDeliveryLease;
  adapter: StagingManagedMediaDeliveryRecoveryAdapter;
  now?: () => Date;
};

export class StagingManagedMediaDeliveryRecoveryError extends Error {
  constructor() {
    super('Staging managed-media delivery recovery input is invalid');
    this.name = 'StagingManagedMediaDeliveryRecoveryError';
  }
}

const leaseSchema = z
  .object({
    assetId: z.string().uuid(),
    assetType: z.enum(['avatar', 'workout_post_image']),
    stateVersion: z.number().int().positive(),
  })
  .strict();

const parseRecoveredAsset = (
  response: unknown,
  lease: StagingManagedMediaExpiredDeliveryLease,
): SocialMediaOwnerAssetDto => {
  const asset = socialMediaOwnerAssetDtoSchema.parse(response);
  if (
    asset.assetId !== lease.assetId ||
    asset.assetType !== lease.assetType ||
    asset.state !== 'quarantined' ||
    asset.stateReasonCode !== 'worker_lease_expired' ||
    asset.stateVersion <= lease.stateVersion ||
    asset.source === null ||
    asset.moderation?.decision !== 'allow' ||
    asset.publicDescriptor !== null ||
    asset.deletedAt !== null ||
    asset.quarantinedAt === null
  ) {
    throw new Error('Recovered delivery asset invariant failed');
  }
  return asset;
};

const sameRecoveredAsset = (
  left: SocialMediaOwnerAssetDto,
  right: SocialMediaOwnerAssetDto,
): boolean => JSON.stringify(left) === JSON.stringify(right);

const createSteps =
  (): StagingManagedMediaDeliveryRecoveryEvidence['steps'] => [
    { id: 'capabilities_before', outcome: 'not_run' },
    { id: 'recover_owned_asset', outcome: 'not_run' },
    { id: 'replay_owned_asset', outcome: 'not_run' },
    { id: 'read_owned_asset', outcome: 'not_run' },
    { id: 'capabilities_after', outcome: 'not_run' },
  ];

export const runStagingManagedMediaDeliveryRecovery = async ({
  plan: rawPlan,
  confirmation,
  syntheticOwnerId: rawOwnerId,
  lease: rawLease,
  adapter,
  now = () => new Date(),
}: StagingManagedMediaDeliveryRecoveryInput): Promise<StagingManagedMediaDeliveryRecoveryEvidence> => {
  let plan: StagingSmokePlan;
  let syntheticOwnerId: string;
  let lease: StagingManagedMediaExpiredDeliveryLease;
  try {
    plan = parseStagingSmokePlan(rawPlan);
    syntheticOwnerId = z.string().uuid().parse(rawOwnerId);
    lease = Object.freeze(leaseSchema.parse(rawLease));
    if (confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
  } catch {
    throw new StagingManagedMediaDeliveryRecoveryError();
  }

  const startedAt = now().toISOString();
  const steps = createSteps();
  let failureStage: StagingManagedMediaDeliveryRecoveryStepId | undefined;
  let capabilitiesBefore = false;
  let capabilitiesAfter = false;
  let immutablePrefixCleanupVerified = false;
  let recoveryVerified = false;
  let replayVerified = false;
  let ownerReadVerified = false;
  let recovered: SocialMediaOwnerAssetDto | undefined;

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
      recovered = parseRecoveredAsset(
        await adapter.recoverExpiredOwnedAsset(
          syntheticOwnerId,
          lease.assetId,
        ),
        lease,
      );
      immutablePrefixCleanupVerified = true;
      recoveryVerified = true;
      steps[1]!.outcome = 'passed';
    } catch {
      steps[1]!.outcome = 'failed';
      failureStage = 'recover_owned_asset';
    }
  }

  if (!failureStage && recovered) {
    try {
      const replay = parseRecoveredAsset(
        await adapter.recoverExpiredOwnedAsset(
          syntheticOwnerId,
          lease.assetId,
        ),
        lease,
      );
      replayVerified = sameRecoveredAsset(recovered, replay);
      steps[2]!.outcome = replayVerified ? 'passed' : 'failed';
      if (!replayVerified) failureStage = 'replay_owned_asset';
    } catch {
      steps[2]!.outcome = 'failed';
      failureStage = 'replay_owned_asset';
    }
  }

  if (!failureStage && recovered) {
    try {
      const owned = parseRecoveredAsset(
        await adapter.getOwnedAsset(syntheticOwnerId, lease.assetId),
        lease,
      );
      ownerReadVerified = sameRecoveredAsset(recovered, owned);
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
    immutablePrefixCleanupVerified &&
    recoveryVerified &&
    replayVerified &&
    ownerReadVerified;

  return {
    schemaVersion: STAGING_MANAGED_MEDIA_DELIVERY_RECOVERY_EVIDENCE_VERSION,
    targetEnvironment: 'staging',
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: plan.allowedHostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_delivery_recovery',
    startedAt,
    completedAt: now().toISOString(),
    outcome: passed ? 'passed' : 'failed',
    ...(failureStage ? { failureStage } : {}),
    capabilitiesRemainedDisabled: capabilitiesBefore && capabilitiesAfter,
    immutablePrefixCleanupVerified,
    recoveryVerified,
    replayVerified,
    ownerReadVerified,
    steps,
  };
};
