import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  createSocialMediaAssetInputSchema,
  socialMediaPublicDescriptorSchema,
} from './contracts.js';

const makeVariant = (assetId: string, name: string, size: number) => {
  const contentHash = 'a'.repeat(64);
  return {
    width: size,
    height: size,
    mimeType: 'image/jpeg' as const,
    contentHash,
    url: `https://media.test.invalid/public/social-media/v1/${assetId}/${name}/${contentHash}.jpg`,
  };
};

const avatarDescriptor = () => {
  const assetId = randomUUID();
  return {
    schemaVersion: 1 as const,
    assetId,
    assetType: 'avatar' as const,
    width: 512,
    height: 512,
    aspectRatio: 1,
    placeholder: { type: 'average_color' as const, value: '#123456' },
    variants: {
      avatar_64: makeVariant(assetId, 'avatar_64', 64),
      avatar_128: makeVariant(assetId, 'avatar_128', 128),
      avatar_256: makeVariant(assetId, 'avatar_256', 256),
      avatar_512: makeVariant(assetId, 'avatar_512', 512),
    },
  };
};

const storyDescriptor = () => {
  const assetId = randomUUID();
  return {
    schemaVersion: 1 as const,
    assetId,
    assetType: 'story_image' as const,
    width: 1080,
    height: 1920,
    aspectRatio: 1080 / 1920,
    placeholder: { type: 'average_color' as const, value: '#123456' },
    variants: {
      post_320: makeVariant(assetId, 'post_320', 320),
      post_640: makeVariant(assetId, 'post_640', 640),
      post_1080: makeVariant(assetId, 'post_1080', 1080),
      post_1440: makeVariant(assetId, 'post_1440', 1440),
    },
  };
};

describe('socialMediaPublicDescriptorSchema', () => {
  it('accepts only the exact managed immutable avatar variant set', () => {
    expect(
      socialMediaPublicDescriptorSchema.parse(avatarDescriptor()),
    ).toBeTruthy();

    const missing = avatarDescriptor();
    delete (missing.variants as Partial<typeof missing.variants>).avatar_64;
    expect(() => socialMediaPublicDescriptorSchema.parse(missing)).toThrow(
      'bounded variant set',
    );
  });

  it('accepts story_image with the bounded post-style derivative set', () => {
    expect(
      socialMediaPublicDescriptorSchema.parse(storyDescriptor()),
    ).toBeTruthy();
    expect(
      createSocialMediaAssetInputSchema.parse({
        schemaVersion: 1,
        assetType: 'story_image',
        idempotencyKey: 'story-media-key-0001',
      }).assetType,
    ).toBe('story_image');
  });

  it('rejects arbitrary, mutable, cross-asset, and non-HTTPS URLs', () => {
    for (const url of [
      'https://example.com/avatar.jpg',
      'http://media.test.invalid/public/social-media/v1/x.jpg',
      `https://media.test.invalid/public/social-media/v1/${randomUUID()}/avatar_64/${'a'.repeat(64)}.jpg`,
    ]) {
      const input = avatarDescriptor();
      input.variants.avatar_64.url = url;
      expect(() => socialMediaPublicDescriptorSchema.parse(input)).toThrow(
        'immutable managed URL',
      );
    }
  });
});
