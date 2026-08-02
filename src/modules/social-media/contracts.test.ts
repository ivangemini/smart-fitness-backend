import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { socialMediaPublicDescriptorSchema } from './contracts.js';

const descriptor = () => {
  const assetId = randomUUID();
  const ownerId = randomUUID();
  const makeVariant = (name: string, size: number) => {
    const contentHash = 'a'.repeat(64);
    return {
      width: size,
      height: size,
      mimeType: 'image/jpeg' as const,
      contentHash,
      url: `https://media.test.invalid/public/social-media/v1/${ownerId}/${assetId}/${name}/${contentHash}.jpg`,
    };
  };
  return {
    schemaVersion: 1 as const,
    assetId,
    assetType: 'avatar' as const,
    width: 512,
    height: 512,
    aspectRatio: 1,
    placeholder: { type: 'average_color' as const, value: '#123456' },
    variants: {
      avatar_64: makeVariant('avatar_64', 64),
      avatar_128: makeVariant('avatar_128', 128),
      avatar_256: makeVariant('avatar_256', 256),
      avatar_512: makeVariant('avatar_512', 512),
    },
  };
};

describe('socialMediaPublicDescriptorSchema', () => {
  it('accepts only the exact managed immutable variant set', () => {
    expect(socialMediaPublicDescriptorSchema.parse(descriptor())).toBeTruthy();

    const missing = descriptor();
    delete (missing.variants as Partial<typeof missing.variants>).avatar_64;
    expect(() => socialMediaPublicDescriptorSchema.parse(missing)).toThrow(
      'bounded variant set',
    );
  });

  it('rejects arbitrary, mutable, cross-asset, and non-HTTPS URLs', () => {
    for (const url of [
      'https://example.com/avatar.jpg',
      'http://media.test.invalid/public/social-media/v1/x.jpg',
      `https://media.test.invalid/public/social-media/v1/${randomUUID()}/${randomUUID()}/avatar_64/${'a'.repeat(64)}.jpg`,
    ]) {
      const input = descriptor();
      input.variants.avatar_64.url = url;
      expect(() => socialMediaPublicDescriptorSchema.parse(input)).toThrow(
        'immutable managed URL',
      );
    }
  });
});
