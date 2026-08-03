import { z } from 'zod';

import {
  socialMediaOwnerAssetDtoSchema,
  type SocialMediaOwnerAssetDto,
} from '../modules/social-media/upload-contracts.js';
import type { SocialMediaVariantName } from '../modules/social-media/contracts.js';
import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

export const STAGING_MANAGED_MEDIA_DELIVERY_OBSERVATION_EVIDENCE_VERSION =
  'smart-fitness.staging-managed-media-delivery-observation-evidence.v1' as const;

export type StagingManagedMediaDeliveryObservationStepId =
  | 'capabilities_before'
  | 'read_owned_asset'
  | 'observe_variants'
  | 'replay_variants'
  | 'delete_owned_asset'
  | 'verify_deleted_asset'
  | 'verify_variants_deleted'
  | 'capabilities_after';

export type StagingManagedMediaPublicVariantObservation = {
  status: 200 | 404;
  contentType: 'image/jpeg' | null;
  cacheControl: string | null;
  contentHash: string | null;
};

export type StagingManagedMediaDeliveryObservationAdapter = {
  verifyCapabilitiesDisabled(): Promise<boolean>;
  getOwnedAsset(ownerId: string, assetId: string): Promise<unknown>;
  observePublicVariant(url: string): Promise<unknown>;
  deleteOwnedAsset(
    ownerId: string,
    assetId: string,
    expectedStateVersion: number,
  ): Promise<unknown>;
};

export type StagingManagedMediaDeliveryObservationEvidence = {
  schemaVersion: typeof STAGING_MANAGED_MEDIA_DELIVERY_OBSERVATION_EVIDENCE_VERSION;
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  deliveryHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_delivery_observation';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: StagingManagedMediaDeliveryObservationStepId;
  capabilitiesRemainedDisabled: boolean;
  descriptorVerified: boolean;
  trustedHostnameVerified: boolean;
  immutableCacheVerified: boolean;
  contentIdentityVerified: boolean;
  replayVerified: boolean;
  privateScopeLeakageRejected: boolean;
  deletionVerified: boolean;
  variantDeletionVerified: boolean;
  variantCount: number;
  steps: Array<{
    id: StagingManagedMediaDeliveryObservationStepId;
    outcome: 'passed' | 'failed' | 'not_run';
  }>;
};

export type StagingManagedMediaDeliveryObservationInput = {
  plan: StagingSmokePlan;
  confirmation: string;
  syntheticOwnerId: string;
  assetId: string;
  trustedDeliveryHostname: string;
  adapter: StagingManagedMediaDeliveryObservationAdapter;
  now?: () => Date;
};

export class StagingManagedMediaDeliveryObservationError extends Error {
  constructor() {
    super('Staging managed-media delivery observation input is invalid');
    this.name = 'StagingManagedMediaDeliveryObservationError';
  }
}

const ownerIdSchema = z.string().uuid();
const assetIdSchema = z.string().uuid();
const hostnameSchema = z
  .string()
  .min(1)
  .max(253)
  .transform((value) => value.toLowerCase());
const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/u);
const observationSchema = z
  .object({
    status: z.union([z.literal(200), z.literal(404)]),
    contentType: z.literal('image/jpeg').nullable(),
    cacheControl: z.string().max(512).nullable(),
    contentHash: sha256Schema.nullable(),
  })
  .strict();

const immutableCachePattern =
  /(?:^|,)\s*public\s*(?:,|$).*max-age=(?:31536000|[3-9]\d{7,})\b.*(?:^|,)\s*immutable\s*(?:,|$)/iu;
const forbiddenPublicScopePattern =
  /private|quarantine|signature|credential|token|x-amz-|signed/i;

const createSteps =
  (): StagingManagedMediaDeliveryObservationEvidence['steps'] => [
    { id: 'capabilities_before', outcome: 'not_run' },
    { id: 'read_owned_asset', outcome: 'not_run' },
    { id: 'observe_variants', outcome: 'not_run' },
    { id: 'replay_variants', outcome: 'not_run' },
    { id: 'delete_owned_asset', outcome: 'not_run' },
    { id: 'verify_deleted_asset', outcome: 'not_run' },
    { id: 'verify_variants_deleted', outcome: 'not_run' },
    { id: 'capabilities_after', outcome: 'not_run' },
  ];

const parseDeliveredAsset = (
  response: unknown,
  assetId: string,
): SocialMediaOwnerAssetDto => {
  const asset = socialMediaOwnerAssetDtoSchema.parse(response);
  if (
    asset.assetId !== assetId ||
    asset.state !== 'approved' ||
    asset.stateReasonCode !== null ||
    asset.moderation?.decision !== 'allow' ||
    asset.publicDescriptor === null ||
    asset.deletedAt !== null
  ) {
    throw new Error('Delivered media asset invariant failed');
  }
  return asset;
};

const parseDeletedAsset = (
  response: unknown,
  delivered: SocialMediaOwnerAssetDto,
): SocialMediaOwnerAssetDto => {
  const asset = socialMediaOwnerAssetDtoSchema.parse(response);
  if (
    asset.assetId !== delivered.assetId ||
    asset.assetType !== delivered.assetType ||
    asset.state !== 'deleted' ||
    asset.stateReasonCode !== 'user_deleted' ||
    asset.stateVersion <= delivered.stateVersion ||
    asset.publicDescriptor !== null ||
    asset.deletedAt === null
  ) {
    throw new Error('Deleted media asset invariant failed');
  }
  return asset;
};

const variantEntries = (asset: SocialMediaOwnerAssetDto) =>
  Object.entries(asset.publicDescriptor!.variants) as Array<
    [
      SocialMediaVariantName,
      NonNullable<
        (typeof asset.publicDescriptor)['variants'][SocialMediaVariantName]
      >,
    ]
  >;

const validatePublicUrl = (
  urlValue: string,
  trustedDeliveryHostname: string,
): boolean => {
  const url = new URL(urlValue);
  return (
    url.protocol === 'https:' &&
    url.hostname.toLowerCase() === trustedDeliveryHostname &&
    url.username === '' &&
    url.password === '' &&
    url.search === '' &&
    url.hash === '' &&
    !forbiddenPublicScopePattern.test(url.toString())
  );
};

const validateAvailableObservation = (
  response: unknown,
  expectedHash: string,
): StagingManagedMediaPublicVariantObservation => {
  const observation = observationSchema.parse(response);
  if (
    observation.status !== 200 ||
    observation.contentType !== 'image/jpeg' ||
    observation.contentHash !== expectedHash ||
    observation.cacheControl === null ||
    !immutableCachePattern.test(observation.cacheControl)
  ) {
    throw new Error('Immutable delivery observation invariant failed');
  }
  return observation;
};

const validateDeletedObservation = (response: unknown): void => {
  const observation = observationSchema.parse(response);
  if (
    observation.status !== 404 ||
    observation.contentType !== null ||
    observation.cacheControl !== null ||
    observation.contentHash !== null
  ) {
    throw new Error('Deleted delivery variant remained observable');
  }
};

export const runStagingManagedMediaDeliveryObservation = async ({
  plan: rawPlan,
  confirmation,
  syntheticOwnerId: rawOwnerId,
  assetId: rawAssetId,
  trustedDeliveryHostname: rawHostname,
  adapter,
  now = () => new Date(),
}: StagingManagedMediaDeliveryObservationInput): Promise<StagingManagedMediaDeliveryObservationEvidence> => {
  let plan : StagingSmokePlan;
  let syntheticOwnerId: string;
  let assetId: string;
  let trustedDeliveryHostname: string;
  try {
    plan = parseStagingSmokePlan(rawPlan);
    syntheticOwnerId = ownerIdSchema.parse(rawOwnerId);
    assetId = assetIdSchema.parse(rawAssetId);
    trustedDeliveryHostname = hostnameSchema.parse(rawHostname);
    if (confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
  } catch {
    throw new StagingManagedMediaDeliveryObservationError();
  }

  const startedAt = now().toISOString();
  const steps = createSteps();
  let failureStage: StagingManagedMediaDeliveryObservationStepId | undefined;
  let capabilitiesBefore = false;
  let capabilitiesAfter = false;
  let descriptorVerified = false;
  let trustedHostnameVerified = false;
  let immutableCacheVerified = false;
  let contentIdentityVerified = false;
  let replayVerified = false;
  let privateScopeLeakageRejected = false;
  let deletionVerified = false;
  let variantDeletionVerified = false;
  let variantCount = 0;
  let delivered: SocialMediaOwnerAssetDto | undefined;
  let entries: ReturnType<typeof variantEntries> = [];
  const firstObservations = new Map<
    string,
    StagingManagedMediaPublicVariantObservation
  >();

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
        await adapter.getOwnedAsset(syntheticOwnerId, assetId),
        assetId,
      );
      entries = variantEntries(delivered);
      variantCount = entries.length;
      descriptorVerified = entries.length === 4;
      trustedHostnameVerified = entries.every(([, variant]) =>
        validatePublicUrl(variant.url, trustedDeliveryHostname),
      );
      privateScopeLeakageRejected = !forbiddenPublicScopePattern.test(
        JSON.stringify(delivered.publicDescriptor),
      );
      if (
        !descriptorVerified ||
        !trustedHostnameVerified ||
        !privateScopeLeakageRejected
      ) {
        throw new Error('Public descriptor observation invariant failed');
      }
      steps[1]!.outcome = 'passed';
    } catch {
      steps[1]!.outcome = 'failed';
      failureStage = 'read_owned_asset';
    }
  }

  if (!failureStage) {
    try {
      for (const [name, variant] of entries) {
        firstObservations.set(
          name,
          validateAvailableObservation(
            await adapter.observePublicVariant(variant.url),
            variant.contentHash,
          ),
        );
      }
      immutableCacheVerified = true;
      contentIdentityVerified = true;
      steps[2]!.outcome = 'passed';
    } catch {
      steps[2]!.outcome = 'failed';
      failureStage = 'observe_variants';
    }
  }

  if (!failureStage) {
    try {
      replayVerified = true;
      for (const [name, variant] of entries) {
        const replay = validateAvailableObservation(
          await adapter.observePublicVariant(variant.url),
          variant.contentHash,
        );
        if (
          JSON.stringify(firstObservations.get(name)) !==
          JSON.stringify(replay)
        ) {
          replayVerified = false;
        }
      }
      steps[3]!.outcome = replayVerified ? 'passed' : 'failed';
      if (!replayVerified) failureStage = 'replay_variants';
    } catch {
      steps[3]!.outcome = 'failed';
      failureStage = 'replay_variants';
    }
  }

  if (!failureStage && delivered) {
    try {
      parseDeletedAsset(
        await adapter.deleteOwnedAsset(
          syntheticOwnerId,
          assetId,
          delivered.stateVersion,
        ),
        delivered,
      );
      steps[4]!.outcome = 'passed';
    } catch {
      steps[4]!.outcome = 'failed';
      failureStage = 'delete_owned_asset';
    }
  }

  if (!failureStage && delivered) {
    try {
      parseDeletedAsset(
        await adapter.getOwnedAsset(syntheticOwnerId, assetId),
        delivered,
      );
      deletionVerified = true;
      steps[5]!.outcome = 'passed';
    } catch {
      steps[5]!.outcome = 'failed';
      failureStage = 'verify_deleted_asset';
    }
  }

  if (!failureStage) {
    try {
      for (const [, variant] of entries) {
        validateDeletedObservation(
          await adapter.observePublicVariant(variant.url),
        );
      }
      variantDeletionVerified = true;
      steps[6]!.outcome = 'passed';
    } catch {
      steps[6]!.outcome = 'failed';
      failureStage = 'verify_variants_deleted';
    }
  }

  if (capabilitiesBefore) {
    try {
      capabilitiesAfter = await adapter.verifyCapabilitiesDisabled();
      steps[7]!.outcome = capabilitiesAfter ? 'passed' : 'failed';
      if (!capabilitiesAfter && !failureStage)
        failureStage = 'capabilities_after';
    } catch {
      steps[7]!.outcome = 'failed';
      if (!failureStage) failureStage = 'capabilities_after';
    }
  }

  const passed =
    !failureStage &&
    capabilitiesBefore &&
    capabilitiesAfter &&
    descriptorVerified &&
    trustedHostnameVerified &&
    immutableCacheVerified &&
    contentIdentityVerified &&
    replayVerified &&
    privateScopeLeakageRejected &&
    deletionVerified &&
    variantDeletionVerified;

  return {
    schemaVersion: STAGING_MANAGED_MEDIA_DELIVERY_OBSERVATION_EVIDENCE_VERSION,
    targetEnvironment: 'staging',
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: plan.allowedHostname,
    deliveryHostname: trustedDeliveryHostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_delivery_observation',
    startedAt,
    completedAt: now().toISOString(),
    outcome: passed ? 'passed' : 'failed',
    ...(failureStage ? { failureStage } : {}),
    capabilitiesRemainedDisabled: capabilitiesBefore && capabilitiesAfter,
    descriptorVerified,
    trustedHostnameVerified,
    immutableCacheVerified,
    contentIdentityVerified,
    replayVerified,
    privateScopeLeakageRejected,
    deletionVerified,
    variantDeletionVerified,
    variantCount,
    steps,
  };
};
