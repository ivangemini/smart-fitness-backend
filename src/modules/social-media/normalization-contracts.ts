import { z } from 'zod';

import { PRIVATE_MODERATION_MASTER_KEY_PREFIX } from '../object-storage/contracts.js';

export const SOCIAL_MEDIA_NORMALIZATION_VERSION = 1 as const;
export const SOCIAL_MEDIA_NORMALIZED_MASTER_TYPE = 'image/jpeg' as const;
export const SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_BYTES = 8 * 1024 * 1024;
export const SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_DIMENSION = 2048;
export const SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_PIXELS =
  SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_DIMENSION ** 2;

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/u);

export const normalizedSocialMediaMasterSchema = z
  .object({
    normalizationVersion: z.literal(SOCIAL_MEDIA_NORMALIZATION_VERSION),
    objectKey: z
      .string()
      .startsWith(PRIVATE_MODERATION_MASTER_KEY_PREFIX)
      .max(512),
    mediaType: z.literal(SOCIAL_MEDIA_NORMALIZED_MASTER_TYPE),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_BYTES),
    width: z
      .number()
      .int()
      .positive()
      .max(SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_DIMENSION),
    height: z
      .number()
      .int()
      .positive()
      .max(SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_DIMENSION),
    pixelCount: z
      .number()
      .int()
      .positive()
      .max(SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_PIXELS),
    sha256: sha256Schema,
  })
  .strict()
  .refine((master) => master.pixelCount === master.width * master.height, {
    path: ['pixelCount'],
    message: 'Normalized pixel count does not match dimensions',
  });
export type NormalizedSocialMediaMaster = z.infer<
  typeof normalizedSocialMediaMasterSchema
>;

export const buildPrivateModerationMasterObjectKey = (
  ownerId: string,
  assetId: string,
  sha256: string,
): string =>
  `${PRIVATE_MODERATION_MASTER_KEY_PREFIX}${ownerId}/${assetId}/${sha256}.jpg`;
