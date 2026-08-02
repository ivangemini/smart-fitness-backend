import { describe, expect, it } from 'vitest';

import {
  assertManagedMediaAssetPrefix,
  assertManagedMediaObjectKey,
  buildManagedMediaAssetPrefix,
  buildManagedMediaVariantObjectKey,
  readManagedMediaObjectContentHash,
} from './contracts.js';

const assetId = '11111111-1111-4111-8111-111111111111';
const contentHash = 'a'.repeat(64);

describe('immutable media namespace contracts', () => {
  it('builds exact owner-opaque asset and content-hashed variant paths', () => {
    const prefix = buildManagedMediaAssetPrefix(assetId);
    const objectKey = buildManagedMediaVariantObjectKey({
      assetId,
      variantName: 'avatar_64',
      contentHash,
    });

    expect(prefix).toBe(`public/social-media/v1/${assetId}/`);
    expect(objectKey).toBe(`${prefix}avatar_64/${contentHash}.jpg`);
    expect(() => assertManagedMediaAssetPrefix(prefix)).not.toThrow();
    expect(() => assertManagedMediaObjectKey(objectKey)).not.toThrow();
    expect(readManagedMediaObjectContentHash(objectKey)).toBe(contentHash);
  });

  it('rejects noncanonical IDs, nested prefixes, and foreign object layouts', () => {
    for (const prefix of [
      'public/social-media/v1/not-a-uuid/',
      `public/social-media/v1/${assetId}/nested/`,
      `private/social-media/v1/${assetId}/`,
    ]) {
      expect(() => assertManagedMediaAssetPrefix(prefix)).toThrow('prefix');
    }
    for (const objectKey of [
      `public/social-media/v1/${assetId}/${contentHash}.jpg`,
      `public/social-media/v1/${assetId}/avatar_64/${contentHash}.png`,
      `public/social-media/v1/${assetId}/Avatar/${contentHash}.jpg`,
    ]) {
      expect(() => assertManagedMediaObjectKey(objectKey)).toThrow(
        'object key',
      );
    }
  });
});
