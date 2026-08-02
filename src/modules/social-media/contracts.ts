import { z } from 'zod';

export const SOCIAL_MEDIA_LIFECYCLE_VERSION = 1 as const;
export const SOCIAL_MEDIA_PUBLIC_DESCRIPTOR_VERSION = 1 as const;

export const SOCIAL_MEDIA_ASSET_TYPES = [
  'avatar',
  'workout_post_image',
] as const;
export type SocialMediaAssetType = (typeof SOCIAL_MEDIA_ASSET_TYPES)[number];

export const SOCIAL_MEDIA_STATES = [
  'upload_pending',
  'quarantined',
  'processing',
  'review_required',
  'approved',
  'rejected',
  'failed',
  'deleted',
] as const;
export type SocialMediaState = (typeof SOCIAL_MEDIA_STATES)[number];

export const SOCIAL_MEDIA_PIPELINE_TERMINAL_STATES = [
  'review_required',
  'approved',
  'rejected',
  'failed',
  'deleted',
] as const satisfies readonly SocialMediaState[];

export const SOCIAL_MEDIA_LIFECYCLE_TERMINAL_STATES = [
  'deleted',
] as const satisfies readonly SocialMediaState[];

export const SOCIAL_MEDIA_STATE_REASON_CODES = [
  'upload_expired',
  'worker_lease_expired',
  'validation_failed',
  'moderation_review_required',
  'moderation_rejected',
  'processing_failed',
  'delivery_generation_failed',
  'user_deleted',
  'account_deleted',
  'retention_expired',
] as const;
export type SocialMediaStateReasonCode =
  (typeof SOCIAL_MEDIA_STATE_REASON_CODES)[number];

export const SOCIAL_MEDIA_VARIANT_NAMES = [
  'avatar_64',
  'avatar_128',
  'avatar_256',
  'avatar_512',
  'post_320',
  'post_640',
  'post_1080',
  'post_1440',
] as const;
export type SocialMediaVariantName =
  (typeof SOCIAL_MEDIA_VARIANT_NAMES)[number];

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/u);
const isoTimestampSchema = z.string().datetime({ offset: true });

export const socialMediaVariantSchema = z
  .object({
    width: z.number().int().positive().max(4096),
    height: z.number().int().positive().max(4096),
    mimeType: z.literal('image/jpeg'),
    contentHash: sha256Schema,
    url: z.string().url().max(2048),
  })
  .strict();
export type SocialMediaVariant = z.infer<typeof socialMediaVariantSchema>;

export const socialMediaVariantsSchema = z
  .object({
    avatar_64: socialMediaVariantSchema.optional(),
    avatar_128: socialMediaVariantSchema.optional(),
    avatar_256: socialMediaVariantSchema.optional(),
    avatar_512: socialMediaVariantSchema.optional(),
    post_320: socialMediaVariantSchema.optional(),
    post_640: socialMediaVariantSchema.optional(),
    post_1080: socialMediaVariantSchema.optional(),
    post_1440: socialMediaVariantSchema.optional(),
  })
  .strict()
  .refine((variants) => Object.keys(variants).length > 0, {
    message: 'At least one named immutable media variant is required',
  });
export type SocialMediaVariants = z.infer<typeof socialMediaVariantsSchema>;

export const socialMediaPlaceholderSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('blurhash'),
      value: z.string().min(6).max(256),
    })
    .strict(),
  z
    .object({
      type: z.literal('thumbhash'),
      value: z.string().min(8).max(512),
    })
    .strict(),
  z
    .object({
      type: z.literal('average_color'),
      value: z.string().regex(/^#[0-9a-f]{6}$/u),
    })
    .strict(),
]);
export type SocialMediaPlaceholder = z.infer<
  typeof socialMediaPlaceholderSchema
>;

export const socialMediaPublicDescriptorSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_PUBLIC_DESCRIPTOR_VERSION),
    assetId: z.string().uuid(),
    assetType: z.enum(SOCIAL_MEDIA_ASSET_TYPES),
    width: z.number().int().positive().max(4096),
    height: z.number().int().positive().max(4096),
    aspectRatio: z.number().positive().max(100),
    placeholder: socialMediaPlaceholderSchema,
    variants: socialMediaVariantsSchema,
  })
  .strict()
  .superRefine((descriptor, context) => {
    const expectedRatio = descriptor.width / descriptor.height;
    if (Math.abs(descriptor.aspectRatio - expectedRatio) > 0.001) {
      context.addIssue({
        code: 'custom',
        message: 'Media descriptor aspect ratio does not match dimensions',
        path: ['aspectRatio'],
      });
    }
    const variantNames = Object.keys(
      descriptor.variants,
    ) as SocialMediaVariantName[];
    const expectedNames: SocialMediaVariantName[] =
      descriptor.assetType === 'avatar'
        ? ['avatar_64', 'avatar_128', 'avatar_256', 'avatar_512']
        : ['post_320', 'post_640', 'post_1080', 'post_1440'];
    if (
      variantNames.length !== expectedNames.length ||
      expectedNames.some((name) => !variantNames.includes(name))
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Media descriptor does not contain the bounded variant set',
        path: ['variants'],
      });
    }
    for (const name of variantNames) {
      const variant = descriptor.variants[name];
      if (!variant) continue;
      const url = new URL(variant.url);
      const expectedSuffix = `/${descriptor.assetId}/${name}/${variant.contentHash}.jpg`;
      if (
        url.protocol !== 'https:' ||
        !url.pathname.includes('/public/social-media/v1/') ||
        !url.pathname.endsWith(expectedSuffix)
      ) {
        context.addIssue({
          code: 'custom',
          message: 'Media variant URL is not an immutable managed URL',
          path: ['variants', name, 'url'],
        });
      }
    }
  });
export type SocialMediaPublicDescriptor = z.infer<
  typeof socialMediaPublicDescriptorSchema
>;

export const createSocialMediaAssetInputSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_LIFECYCLE_VERSION),
    assetType: z.enum(SOCIAL_MEDIA_ASSET_TYPES),
    idempotencyKey: z.string().min(16).max(128),
  })
  .strict();
export type CreateSocialMediaAssetInput = z.infer<
  typeof createSocialMediaAssetInputSchema
>;

export const socialMediaAssetInternalDtoSchema = z
  .object({
    schemaVersion: z.literal(SOCIAL_MEDIA_LIFECYCLE_VERSION),
    assetId: z.string().uuid(),
    ownerId: z.string().uuid(),
    assetType: z.enum(SOCIAL_MEDIA_ASSET_TYPES),
    state: z.enum(SOCIAL_MEDIA_STATES),
    stateVersion: z.number().int().positive(),
    stateReasonCode: z.enum(SOCIAL_MEDIA_STATE_REASON_CODES).nullable(),
    processingLeaseExpiresAt: isoTimestampSchema.nullable(),
    publicDescriptor: socialMediaPublicDescriptorSchema.nullable(),
    retentionUntil: isoTimestampSchema.nullable(),
    createdAt: isoTimestampSchema,
    updatedAt: isoTimestampSchema,
    lastTransitionAt: isoTimestampSchema,
    quarantinedAt: isoTimestampSchema.nullable(),
    processingStartedAt: isoTimestampSchema.nullable(),
    reviewRequiredAt: isoTimestampSchema.nullable(),
    approvedAt: isoTimestampSchema.nullable(),
    rejectedAt: isoTimestampSchema.nullable(),
    failedAt: isoTimestampSchema.nullable(),
    deletedAt: isoTimestampSchema.nullable(),
  })
  .strict();
export type SocialMediaAssetInternalDto = z.infer<
  typeof socialMediaAssetInternalDtoSchema
>;

export const isSocialMediaPipelineTerminalState = (
  state: SocialMediaState,
): boolean =>
  SOCIAL_MEDIA_PIPELINE_TERMINAL_STATES.includes(
    state as (typeof SOCIAL_MEDIA_PIPELINE_TERMINAL_STATES)[number],
  );

export const isSocialMediaLifecycleTerminalState = (
  state: SocialMediaState,
): boolean =>
  SOCIAL_MEDIA_LIFECYCLE_TERMINAL_STATES.includes(
    state as (typeof SOCIAL_MEDIA_LIFECYCLE_TERMINAL_STATES)[number],
  );
