import { z } from 'zod';

import {
  SOCIAL_MEDIA_ASSET_TYPES,
  SOCIAL_MEDIA_LIFECYCLE_VERSION,
} from './contracts.js';

export const SOCIAL_MEDIA_UPLOAD_VERSION = 1 as const;
export const SOCIAL_MEDIA_VALIDATION_VERSION = 1 as const;

export const SOCIAL_MEDIA_UPLOAD_TYPES = [
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
] as const;
export type SocialMediaUploadType =
  (typeof SOCIAL_MEDIA_UPLOAD_TYPES)[number];

export const SOCIAL_MEDIA_UPLOAD_LIMITS = {
  avatar: {
    maxBytes: 8 * 1024 * 1024,
    maxPixels: 25_000_000,
    maxDimension: 10_000,
  },
  workout_post_image: {
    maxBytes: 15 * 1024 * 1024,
    maxPixels: 40_000_000,
    maxDimension: 12_000,
  },
} as const;

export const createSocialMediaUploadSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_UPLOAD_VERSION),
    assetType: z.enum(SOCIAL_MEDIA_ASSET_TYPES),
    mediaType: z.enum(SOCIAL_MEDIA_UPLOAD_TYPES),
    byteSize: z.number().int().positive().max(15 * 1024 * 1024),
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

export const socialMediaAssetParamsSchema = z
  .object({ assetId: z.string().uuid() })
  .strict();

const isoTimestampSchema = z.string().datetime({ offset: true });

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

export type ValidatedSocialMediaSource = {
  validationVersion: typeof SOCIAL_MEDIA_VALIDATION_VERSION;
  mediaType: SocialMediaUploadType;
  byteSize: number;
  width: number;
  height: number;
  pixelCount: number;
  sha256: string;
};

export const buildPrivateQuarantineObjectKey = (
  ownerId: string,
  assetId: string,
): string => `private/quarantine/v1/${ownerId}/${assetId}/source`;

export const assertSupportedMediaLifecycleVersion = (
  version: number,
): void => {
  if (version !== SOCIAL_MEDIA_LIFECYCLE_VERSION) {
    throw new Error('Unsupported Social media lifecycle version');
  }
};
