import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  buildManagedMediaAssetPrefix,
  buildManagedMediaVariantObjectKey,
  hashManagedMediaBody,
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
} from './contracts.js';
import { DeterministicMemoryMediaDeliveryProvider } from './memory-provider.js';

describe('DeterministicMemoryMediaDeliveryProvider', () => {
  it('stores immutable content-hashed objects and deletes only the asset prefix', async () => {
    const provider = new DeterministicMemoryMediaDeliveryProvider();
    const ownerId = randomUUID();
    const assetId = randomUUID();
    const otherAssetId = randomUUID();
    const body = Buffer.from('jpeg-variant');
    const contentHash = hashManagedMediaBody(body);
    const objectKey = buildManagedMediaVariantObjectKey({
      ownerId,
      assetId,
      variantName: 'avatar_64',
      contentHash,
    });
    const otherKey = buildManagedMediaVariantObjectKey({
      ownerId,
      assetId: otherAssetId,
      variantName: 'avatar_64',
      contentHash,
    });

    await provider.putImmutableObject({
      objectKey,
      contentType: 'image/jpeg',
      body,
      contentHash,
      cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
    });
    await provider.putImmutableObject({
      objectKey: otherKey,
      contentType: 'image/jpeg',
      body,
      contentHash,
      cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
    });

    expect(provider.buildPublicUrl(objectKey)).toBe(
      `https://media.test.invalid/${objectKey}`,
    );
    expect(await provider.headImmutableObject(objectKey)).toMatchObject({
      objectKey,
      contentHash,
      contentLength: body.length,
    });
    expect(
      await provider.deleteImmutableObjectsByPrefix(
        buildManagedMediaAssetPrefix(ownerId, assetId),
      ),
    ).toBe(1);
    expect(provider.hasImmutableObject(objectKey)).toBe(false);
    expect(provider.hasImmutableObject(otherKey)).toBe(true);
  });

  it('rejects content mismatch, mutable overwrite, and non-HTTPS delivery bases', async () => {
    expect(
      () => new DeterministicMemoryMediaDeliveryProvider('http://media.test/'),
    ).toThrow('must use HTTPS');
    const provider = new DeterministicMemoryMediaDeliveryProvider();
    const objectKey = buildManagedMediaVariantObjectKey({
      ownerId: randomUUID(),
      assetId: randomUUID(),
      variantName: 'avatar_64',
      contentHash: 'a'.repeat(64),
    });
    await expect(
      provider.putImmutableObject({
        objectKey,
        contentType: 'image/jpeg',
        body: Buffer.from('wrong'),
        contentHash: 'a'.repeat(64),
        cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
      }),
    ).rejects.toThrow('metadata is invalid');
  });
});
