import { z } from 'zod';

import {
  socialMediaOwnerAssetDtoSchema,
  type SocialMediaOwnerAssetDto,
} from '../modules/social-media/upload-contracts.js';
import type { StagingManagedMediaQuarantineLease } from './staging-managed-media-quarantine-lease.js';
import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

export const STAGING_MANAGED_MEDIA_MODERATION_PROCESSING_EVIDENCE_VERSION =
  'smart-fitness.staging-managed-media-moderation-processing-evidence.v1' as const;

export type StagingManagedMediaModerationDecision =
  | 'allow'
  | 'review_required'
  | 'reject'
  | 'not_observed';

export type StagingManagedMediaModerationProcessingStepId =
  | 'capabilities_before'
  | 'process_owned_asset'
  | 'replay_owned_asset'
  | 'read_owned_asset'
  | 'capabilities_after';

export type StagingManagedMediaModerationProcessingEvidence = {
  schemaVersion: typeof STAGING_MANAGED_MEDIA_MODERATION_PROCESSING_EVIDENCE_VERSION;
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_moderation_processing';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: StagingManagedMediaModerationProcessingStepId;
  capabilitiesRemainedDisabled: boolean;
  processingVerified: boolean;
  replayVerified: boolean;
  ownerReadVerified: boolean;
  decision: StagingManagedMediaModerationDecision;
  steps: Array<{
    id: StagingManagedMediaModerationProcessingStepId;
    outcome: 'passed' | 'failed' | 'not_run';
  }>;
};

export type StagingManagedMediaModerationProcessingAdapter = {
  verifyCapabilitiesDisabled(): Promise<boolean>;
  processOwnedAsset(ownerId: string, assetId: string): Promise<unknown>;
  getOwnedAsset(ownerId: string, assetId: string): Promise<unknown>;
};

export type StagingManagedMediaModerationProcessingInput = {
  plan: StagingSmokePlan;
  confirmation: string;
  syntheticOwnerId: string;
  lease: StagingManagedMediaQuarantineLease;
  adapter: StagingManagedMediaModerationProcessingAdapter;
  now?: () => Date;
};

export class StagingManagedMediaModerationProcessingError extends Error {
  constructor() {
    super('Staging managed-media moderation processing input is invalid');
    this.name = 'StagingManagedMediaModerationProcessingError';
  }
}

const leaseSchema = z
  .object({
    assetId: z.string().uuid(),
    assetType: z.enum(['avatar', 'workout_post_image']),
    stateVersion: z.number().int().positive(),
  })
  .strict();

const expectedState = (
  decision: Exclude<StagingManagedMediaModerationDecision, 'not_observed'>,
): SocialMediaOwnerAssetDto['state'] =>
  decision === 'allow'
    ? 'quarantined'
    : decision === 'review_required'
      ? 'review_required'
      : 'rejected';

const expectedReason = (
  decision: Exclude<StagingManagedMediaModerationDecision, 'not_observed'>,
): SocialMediaOwnerAssetDto['stateReasonCode'] =>
  decision === 'allow'
    ? null
    : decision === 'review_required'
      ? 'moderation_review_required'
      : 'moderation_rejected';

const parseProcessedAsset = (
  response: unknown,
  lease: StagingManagedMediaQuarantineLease,
): SocialMediaOwnerAssetDto => {
  const asset = socialMediaOwnerAssetDtoSchema.parse(response);
  const decision = asset.moderation?.decision;
  if (
    asset.assetId !== lease.assetId ||
    asset.assetType !== lease.assetType ||
    asset.stateVersion <= lease.stateVersion ||
    asset.source === null ||
    asset.moderation === null ||
    asset.publicDescriptor !== null ||
    asset.deletedAt !== null ||
    asset.quarantinedAt === null ||
    decision === undefined ||
    asset.state !== expectedState(decision) ||
    asset.stateReasonCode !== expectedReason(decision)
  ) {
    throw new Error('Processed media asset invariant failed');
  }
  return asset;
};

const sameProcessedAsset = (
  left: SocialMediaOwnerAssetDto,
  right: SocialMediaOwnerAssetDto,
): boolean => JSON.stringify(left) === JSON.stringify(right);

const createSteps =
  (): StagingManagedMediaModerationProcessingEvidence['steps'] => [
    { id: 'capabilities_before', outcome: 'not_run' },
    { id: 'process_owned_asset', outcome: 'not_run' },
    { id: 'replay_owned_asset', outcome: 'not_run' },
    { id: 'read_owned_asset', outcome: 'not_run' },
    { id: 'capabilities_after', outcome: 'not_run' },
  ];

export const runStagingManagedMediaModerationProcessing = async ({
  plan: rawPlan,
  confirmation,
  syntheticOwnerId: rawOwnerId,
  lease: rawLease,
  adapter,
  now = () => new Date(),
}: StagingManagedMediaModerationProcessingInput): Promise<StagingManagedMediaModerationProcessingEvidence> => {
  let plan: StagingSmokePlan;
  let syntheticOwnerId: string;
  let lease: StagingManagedMediaQuarantineLease;
  try {
    plan = parseStagingSmokePlan(rawPlan);
    syntheticOwnerId = z.string().uuid().parse(rawOwnerId);
    lease = Object.freeze(leaseSchema.parse(rawLease));
    if (confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
  } catch {
    throw new StagingManagedMediaModerationProcessingError();
  }

  const startedAt = now().toISOString();
  const steps = createSteps();
  let failureStage:
    | StagingManagedMediaModerationProcessingStepId
    | undefined;
  let capabilitiesBefore = false;
  let capabilitiesAfter = false;
  let processingVerified = false;
  let replayVerified = false;
  let ownerReadVerified = false;
  let decision: StagingManagedMediaModerationDecision = 'not_observed';
  let processed: SocialMediaOwnerAssetDto | undefined;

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
      processed = parseProcessedAsset(
        await adapter.processOwnedAsset(syntheticOwnerId, lease.assetId),
        lease,
      );
      processingVerified = true;
      decision = processed.moderation!.decision;
      steps[1]!.outcome = 'passed';
    } catch {
      steps[1]!.outcome = 'failed';
      failureStage = 'process_owned_asset';
    }
  }

  if (!failureStage && processed) {
    try {
      const replay = parseProcessedAsset(
        await adapter.processOwnedAsset(syntheticOwnerId, lease.assetId),
        lease,
      );
      replayVerified = sameProcessedAsset(processed, replay);
      steps[2]!.outcome = replayVerified ? 'passed' : 'failed';
      if (!replayVerified) failureStage = 'replay_owned_asset';
    } catch {
      steps[2]!.outcome = 'failed';
      failureStage = 'replay_owned_asset';
    }
  }

  if (!failureStage && processed) {
    try {
      const owned = parseProcessedAsset(
        await adapter.getOwnedAsset(syntheticOwnerId, lease.assetId),
        lease,
      );
      ownerReadVerified = sameProcessedAsset(processed, owned);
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
    replayVerified &&
    ownerReadVerified;

  return {
    schemaVersion:
      STAGING_MANAGED_MEDIA_MODERATION_PROCESSING_EVIDENCE_VERSION,
    targetEnvironment: 'staging',
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: plan.allowedHostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_moderation_processing',
    startedAt,
    completedAt: now().toISOString(),
    outcome: passed ? 'passed' : 'failed',
    ...(failureStage ? { failureStage } : {}),
    capabilitiesRemainedDisabled: capabilitiesBefore && capabilitiesAfter,
    processingVerified,
    replayVerified,
    ownerReadVerified,
    decision,
    steps,
  };
};
