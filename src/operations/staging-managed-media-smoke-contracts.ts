import { isIP } from 'node:net';

import { z } from 'zod';

import {
  signedPrivateUploadDtoSchema,
  SOCIAL_MEDIA_UPLOAD_LIMITS,
  socialMediaOwnerAssetDtoSchema,
} from '../modules/social-media/upload-contracts.js';

export const stagingManagedMediaFixtureSchema = z
  .object({
    fixtureId: z.string().min(16).max(128),
    idempotencyKey: z.string().min(16).max(128),
    assetType: z.enum(['avatar', 'workout_post_image']),
    mediaType: z.enum(['image/jpeg', 'image/png']),
    bytes: z.instanceof(Uint8Array),
    allowedUploadHostname: z.string().min(1).max(253),
  })
  .strict()
  .superRefine((fixture, context) => {
    const byteLength = fixture.bytes.byteLength;
    if (
      byteLength < 1 ||
      byteLength > SOCIAL_MEDIA_UPLOAD_LIMITS[fixture.assetType].maxBytes
    ) {
      context.addIssue({
        code: 'custom',
        path: ['bytes'],
        message: 'Synthetic media fixture has an invalid byte length',
      });
    }
    const hostname = fixture.allowedUploadHostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      isIP(hostname) !== 0
    ) {
      context.addIssue({
        code: 'custom',
        path: ['allowedUploadHostname'],
        message: 'Signed upload hostname must be an approved DNS name',
      });
    }
  });

export type StagingManagedMediaFixture = z.infer<
  typeof stagingManagedMediaFixtureSchema
>;

export const stagingManagedMediaCreateResultSchema = z
  .object({
    asset: socialMediaOwnerAssetDtoSchema,
    upload: signedPrivateUploadDtoSchema,
  })
  .strict();

export const stagingManagedMediaAssetResultSchema =
  socialMediaOwnerAssetDtoSchema;

export type StagingManagedMediaCreateInput = {
  schemaVersion: 1;
  assetType: StagingManagedMediaFixture['assetType'];
  mediaType: StagingManagedMediaFixture['mediaType'];
  byteSize: number;
  idempotencyKey: string;
};

export type StagingManagedMediaVersionInput = {
  schemaVersion: 1;
  expectedStateVersion: number;
};

export type StagingManagedMediaSignedUploadInput = {
  method: 'PUT';
  url: string;
  headers: Record<string, string>;
  bytes: Uint8Array;
  timeoutMs: number;
};

export type StagingManagedMediaSmokeAdapter = {
  verifyCapabilitiesDisabled(): Promise<boolean>;
  createUpload(input: StagingManagedMediaCreateInput): Promise<unknown>;
  putSignedUpload(input: StagingManagedMediaSignedUploadInput): Promise<void>;
  completeUpload(
    assetId: string,
    input: StagingManagedMediaVersionInput,
  ): Promise<unknown>;
  getAsset(assetId: string): Promise<unknown>;
  deleteAsset(
    assetId: string,
    input: StagingManagedMediaVersionInput,
  ): Promise<unknown>;
};

export const STAGING_MANAGED_MEDIA_STEP_IDS = [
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
  'cleanup_after_failure',
] as const;

export type StagingManagedMediaStepId =
  (typeof STAGING_MANAGED_MEDIA_STEP_IDS)[number];

export type StagingManagedMediaEvidenceStep = {
  id: StagingManagedMediaStepId;
  outcome: 'passed' | 'failed';
  failureCategory?:
    | 'capability_enabled'
    | 'transport'
    | 'invalid_response'
    | 'invariant_failed';
  durationMs: number;
};

export type StagingManagedMediaSmokeEvidence = {
  schemaVersion: 'smart-fitness.staging-managed-media-smoke-evidence.v1';
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_pre_enablement';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  capabilitiesRemainedDisabled: boolean;
  assetDeleted: boolean;
  replayVerified: boolean;
  cleanupAttempted: boolean;
  cleanupSucceeded: boolean;
  steps: StagingManagedMediaEvidenceStep[];
};
