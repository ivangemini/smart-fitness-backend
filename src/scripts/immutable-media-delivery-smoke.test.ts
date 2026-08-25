import { describe, expect, it } from 'vitest';

import {
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
  type ManagedMediaDeliveryProvider,
  type ManagedMediaObjectMetadata,
  type PutImmutableMediaObjectInput,
} from '../modules/media-delivery/index.js';
import { runImmutableMediaDeliverySmoke } from './immutable-media-delivery-smoke.js';

const ASSET_ID = '11111111-1111-4111-8111-111111111111';

class SmokeMediaDeliveryProvider implements ManagedMediaDeliveryProvider {
  readonly objects = new Map<
    string,
    { body: Buffer; metadata: ManagedMediaObjectMetadata }
  >();

  async putImmutableObject(
    input: PutImmutableMediaObjectInput,
  ): Promise<ManagedMediaObjectMetadata> {
    const metadata: ManagedMediaObjectMetadata = {
      objectKey: input.objectKey,
      contentType: input.contentType,
      contentLength: input.body.length,
      contentHash: input.contentHash,
      cacheControl: input.cacheControl,
      createdAt: input.createdAt ?? new Date('2026-08-25T00:00:00.000Z'),
    };
    this.objects.set(input.objectKey, {
      body: Buffer.from(input.body),
      metadata,
    });
    return metadata;
  }

  async headImmutableObject(
    objectKey: string,
  ): Promise<ManagedMediaObjectMetadata | null> {
    return this.objects.get(objectKey)?.metadata ?? null;
  }

  async deleteImmutableObject(objectKey: string): Promise<void> {
    this.objects.delete(objectKey);
  }

  async deleteImmutableObjectsByPrefix(prefix: string): Promise<number> {
    let deleted = 0;
    for (const objectKey of [...this.objects.keys()]) {
      if (!objectKey.startsWith(prefix)) continue;
      this.objects.delete(objectKey);
      deleted += 1;
    }
    return deleted;
  }

  buildPublicUrl(objectKey: string): string {
    return `https://media.example.test/${objectKey}`;
  }
}

const readObjectKey = (input: string | URL): string => {
  const url = new URL(input.toString());
  return url.pathname.replace(/^\//u, '');
};

describe('immutable media delivery smoke', () => {
  it('verifies write, metadata, public read and cleanup without retaining the fixture', async () => {
    const provider = new SmokeMediaDeliveryProvider();

    const evidence = await runImmutableMediaDeliverySmoke({
      provider,
      createAssetId: () => ASSET_ID,
      fetchImpl: async (input) => {
        const stored = provider.objects.get(readObjectKey(input));
        if (!stored) return new Response(null, { status: 404 });
        return new Response(Uint8Array.from(stored.body), {
          status: 200,
          headers: {
            'cache-control': MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
            'content-length': String(stored.body.length),
            'content-type': 'image/jpeg',
          },
        });
      },
    });

    expect(evidence).toEqual({
      schemaVersion: 1,
      feature: 'immutable_media_delivery',
      configured: true,
      write: true,
      metadata: true,
      publicRead: true,
      cleanup: true,
      ready: true,
    });
    expect(provider.objects.size).toBe(0);
  });

  it('fails closed on a public read error and still cleans up the synthetic object', async () => {
    const provider = new SmokeMediaDeliveryProvider();

    const evidence = await runImmutableMediaDeliverySmoke({
      provider,
      createAssetId: () => ASSET_ID,
      fetchImpl: async () => new Response(null, { status: 503 }),
    });

    expect(evidence.ready).toBe(false);
    expect(evidence.failureStage).toBe('public_read');
    expect(evidence.write).toBe(true);
    expect(evidence.metadata).toBe(true);
    expect(evidence.publicRead).toBe(false);
    expect(evidence.cleanup).toBe(true);
    expect(provider.objects.size).toBe(0);
  });
});
