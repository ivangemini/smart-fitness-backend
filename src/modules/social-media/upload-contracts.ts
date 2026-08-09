import { z } from 'zod';

import {
  MEDIA_MODERATION_DECISIONS,
  MEDIA_MODERATION_FAILURE_CODES,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_REASON_CODES,
  MEDIA_MODERATION_SCHEMA_VERSION,
} from '../media-moderation/contracts.js';
import {
  SOCIAL_MEDIA_ASSET_TYPES,
  SOCIAL_MEDIA_LIFECYCLE_VERSION,
  SOCIAL_MEDIA_STATES,
  SOCIAL_MEDIA_STATE_REASON_CODES,
  socialMediaPublicDescriptorSchema,
} from './contracts.js';

export const SOCIAL_MEDIA_UPLOAD_VERSION = 1 as const;
export const SOCIAL_MEDIA_VALIDATION_VERSION = 1 as const;

export const SOCIAL_MEDIA_UPLOAD_TYPES = [
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
] as const;
export type SocialMediaUploadType = (typeof SOCIAL_MEDIA_UPLOAD_TYPES)[number];

const SOCIAL_MEDIA_POST_IMAGE_LIMITS = {
  maxBytes: 15 * 1024 * 1024,
  maxPixels: 40_000_000,
  maxDimension: 12_000,
} as const;

export const SOCIAL_MEDIA_UPLOAD_LIMITS = {
  avatar: {
    maxBytes: 8 * 1024 * 1024,
    maxPixels: 25_000_000,
    maxDimension: 10_000,
  },
  workout_post_image: SOCIAL_MEDIA_POST_IMAGE_LIMITS,
  story_image: SOCIAL_MEDIA_POST_IMAGE_LIMITS,
} as const;

export const createSocialMediaUploadSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_UPLOAD_VERSION),
    assetType: z.enum(SOCIAL_MEDIA_ASSET_TYPES),
    mediaType: z.enum(SOCIAL_MEDIA_UPLOAD_TYPES),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(15 * 1024 * 1024),
    idempotencyKey: z.string().min(16).max(128),
  })
  .strict()
  .superRefine((input, context) => {
    const limit = SOCIAL_MEDIA_UPLOAD_LIMITS[input.assetType].maxBytes;
    if (input.byteSize > limit) {
      context.addIssue({
        code: 'custom',
        path: ['byteSize'],
        message: `Media exceeds the ${input.assetType} byte limit`,
      });
    }
  });
export type CreateSocialMediaUploadInput = z.infer<
  typeof createSocialMediaUploadSchema
>;

export const completeSocialMediaUploadSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_UPLOAD_VERSION),
    expectedStateVersion: z.number().int().positive(),
  })
  .strict();
export type CompleteSocialMediaUploadInput = z.infer<
  typeof completeSocialMediaUploadSchema
>;

export const deleteSocialMediaAssetSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_UPLOAD_VERSION),
    expectedStateVersion: z.number().int().positive(),
  })
  .strict();

export const socialMediaAssetParamsSchema = z
  .object({ assetId: z.string().uuid() })
  .strict();

const isoTimestampSchema = z.string().datetime({ offset: true });
const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/u);

export const signedPrivateUploadDtoSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_UPLOAD_VERSION),
    method: z.literal('PUT'),
    url: z.string().min(1).max(4096),
    headers: z.record(z.string(), z.string()),
    expiresAt: isoTimestampSchema,
  })
  .strict();
export type SignedPrivateUploadDto = z.infer<
  typeof signedPrivateUploadDtoSchema
>;

export const validatedSocialMediaSourceSchema = z
  .object({
    validationVersion: z.literal(SOCIAL_MEDIA_VALIDATION_VERSION),
    mediaType: z.enum(SOCIAL_MEDIA_UPLOAD_TYPES),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(15 * 1024 * 1024),
    width: z.number().int().positive().max(12_000),
    height: z.number().int().positive().max(12_000),
    pixelCount: z.number().int().positive().max(40_000_000),
    sha256: sha256Schema,
  })
  .strict()
  .refine((source) => source.pixelCount === source.width * source.height, {
    path: ['pixelCount'],
    message: 'Validated pixel count does not match dimensions',
  });
export type ValidatedSocialMediaSource = z.infer<
  typeof validatedSocialMediaSourceSchema
>;

export const socialMediaOwnerModerationDtoSchema = z
  .object({
    schemaVersion: z.literal(MEDIA_MODERATION_SCHEMA_VERSION),
    policyVersion: z.literal(MEDIA_MODERATION_POLICY_VERSION),
    decision: z.enum(MEDIA_MODERATION_DECISIONS),
    reasonCodes: z.array(z.enum(MEDIA_MODERATION_REASON_CODES)).max(16),
    failureCode: z.enum(MEDIA_MODERATION_FAILURE_CODES).nullable(),
    normalizedAt: isoTimestampSchema,
    moderatedAt: isoTimestampSchema,
  })
  .strict();
export type SocialMediaOwnerModerationDto = z.infer<
  typeof socialMediaOwnerModerationDtoSchema
>;

export const socialMediaOwnerAssetDtoSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_LIFECYCLE_VERSION),
    assetId: z.string().uuid(),
    assetType: z.enum(SOCIAL_MEDIA_ASSET_TYPES),
    state: z.enum(SOCIAL_MEDIA_STATES),
    stateVersion: z.number().int().positive(),
    stateReasonCode: z.enum(SOCIAL_MEDIA_STATE_REASON_CODES).nullable(),
    uploadExpiresAt: isoTimestampSchema.nullable(),
    declaredMediaType: z.enum(SOCIAL_MEDIA_UPLOAD_TYPES).nullable(),
    declaredByteSize: z.number().int().positive().nullable(),
    source: validatedSocialMediaSourceSchema.nullable(),
    moderation: socialMediaOwnerModerationDtoSchema.nullable(),
    publicDescriptor: socialMediaPublicDescriptorSchema.nullable(),
    createdAt: isoTimestampSchema,
    updatedAt: isoTimestampSchema,
    quarantinedAt: isoTimestampSchema.nullable(),
    failedAt: isoTimestampSchema.nullable(),
    deletedAt: isoTimestampSchema.nullable(),
  })
  .strict();
export type SocialMediaOwnerAssetDto = z.infer<
  typeof socialMediaOwnerAssetDtoSchema
>;

export const buildPrivateQuarantineObjectKey = (
  ownerId: string,
  assetId: string,
): string => `private/quarantine/v1/${ownerId}/${assetId}/source`;

export const assertSupportedMediaLifecycleVersion = (version: number): void => {
  if (version !== SOCIAL_MEDIA_LIFECYCLE_VERSION) {
    throw new Error('Unsupported Social media lifecycle version');
  }
};
