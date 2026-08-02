import type {
  SocialMediaAssetType,
  SocialMediaPlaceholder,
  SocialMediaVariantName,
} from './contracts.js';

export const SOCIAL_MEDIA_DERIVATIVE_VERSION = 1 as const;

export type SocialMediaVariantSpec = {
  name: SocialMediaVariantName;
  width: number;
  height: number | null;
  fit: 'cover' | 'inside';
};

export const SOCIAL_MEDIA_AVATAR_VARIANT_SPECS = [
  { name: 'avatar_64', width: 64, height: 64, fit: 'cover' },
  { name: 'avatar_128', width: 128, height: 128, fit: 'cover' },
  { name: 'avatar_256', width: 256, height: 256, fit: 'cover' },
  { name: 'avatar_512', width: 512, height: 512, fit: 'cover' },
] as const satisfies readonly SocialMediaVariantSpec[];

export const SOCIAL_MEDIA_POST_VARIANT_SPECS = [
  { name: 'post_320', width: 320, height: null, fit: 'inside' },
  { name: 'post_640', width: 640, height: null, fit: 'inside' },
  { name: 'post_1080', width: 1080, height: null, fit: 'inside' },
  { name: 'post_1440', width: 1440, height: null, fit: 'inside' },
] as const satisfies readonly SocialMediaVariantSpec[];

export type GeneratedSocialMediaVariant = {
  name: SocialMediaVariantName;
  width: number;
  height: number;
  contentHash: string;
  body: Buffer;
};

export type GeneratedSocialMediaDerivativeBundle = {
  derivativeVersion: typeof SOCIAL_MEDIA_DERIVATIVE_VERSION;
  assetType: SocialMediaAssetType;
  width: number;
  height: number;
  aspectRatio: number;
  placeholder: SocialMediaPlaceholder;
  variants: GeneratedSocialMediaVariant[];
};

export const getSocialMediaVariantSpecs = (
  assetType: SocialMediaAssetType,
): readonly SocialMediaVariantSpec[] =>
  assetType === 'avatar'
    ? SOCIAL_MEDIA_AVATAR_VARIANT_SPECS
    : SOCIAL_MEDIA_POST_VARIANT_SPECS;
