import { describe, expect, it } from 'vitest';

import type {
  S3CompatibleHttpRequest,
  S3CompatibleHttpResponse,
  S3CompatibleHttpTransport,
} from '../s3-compatible/index.js';
import {
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
  buildManagedMediaAssetPrefix,
  buildManagedMediaVariantObjectKey,
  hashManagedMediaBody,
  type ManagedMediaDeliveryProvider,
  type PutImmutableMediaObjectInput,
} from './contracts.js';
import { DeterministicMemoryMediaDeliveryProvider } from './memory-provider.js';
import { S3CompatibleMediaDeliveryProvider } from './s3-compatible-provider.js';

const FIXED_NOW = new Date('2026-08-02T12:34:56.000Z');
const BUCKET = 'public-media-test';
const FIRST_ASSET_ID = '11111111-1111-4111-8111-111111111111';
const SECOND_ASSET_ID = '22222222-2222-4222-8222-222222222222';

type StoredObject = {
  body: Buffer;
  contentType: string;
  cacheControl: string;
  contentHash: string;
  lastModified: Date;
};

const xmlEscape = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

class DeterministicDeliveryS3Transport implements S3CompatibleHttpTransport {
  private readonly objects = new Map<string, StoredObject>();
  private deleteFailuresRemaining = 0;
  readonly requests: S3CompatibleHttpRequest[] = [];

  constructor(private readonly pageSize = 64) {}

  failNextDelete(): void {
    this.deleteFailuresRemaining += 1;
  }

  async request(
    input: S3CompatibleHttpRequest,
  ): Promise<S3CompatibleHttpResponse> {
    this.requests.push({
      ...input,
      headers: { ...input.headers },
      ...(input.body ? { body: Buffer.from(input.body) } : {}),
    });
    if (!input.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ')) {
      return this.response(403);
    }
    const target = new URL(input.url);
    const path = target.pathname.split('/').filter(Boolean);
    if (path[0] !== BUCKET) throw new Error('Unexpected delivery bucket');
    const objectKey = path.slice(1).map(decodeURIComponent).join('/');

    if (
      input.method === 'GET' &&
      !objectKey &&
      target.searchParams.get('list-type') === '2'
    ) {
      return this.listResponse(target);
    }
    if (!objectKey) return this.response(400);

    if (input.method === 'PUT') {
      const body = input.body;
      if (!body) return this.response(400);
      if (
        input.headers['if-none-match'] === '*' &&
        this.objects.has(objectKey)
      ) {
        return this.response(412);
      }
      const contentHash = input.headers['x-amz-meta-smart-fitness-sha256'];
      if (
        input.headers['content-type'] !== 'image/jpeg' ||
        input.headers['cache-control'] !==
          MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL ||
        input.headers['content-length'] !== String(body.length) ||
        input.headers['x-amz-content-sha256'] !== hashManagedMediaBody(body) ||
        contentHash !== hashManagedMediaBody(body) ||
        input.headers['x-amz-acl'] !== undefined
      ) {
        return this.response(400);
      }
      this.objects.set(objectKey, {
        body: Buffer.from(body),
        contentType: 'image/jpeg',
        cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
        contentHash,
        lastModified: FIXED_NOW,
      });
      return this.response(200, { etag: `"${contentHash}"` });
    }

    if (input.method === 'DELETE') {
      if (this.deleteFailuresRemaining > 0) {
        this.deleteFailuresRemaining -= 1;
        return this.response(503);
      }
      this.objects.delete(objectKey);
      return this.response(204);
    }

    const stored = this.objects.get(objectKey);
    if (!stored) return this.response(404);
    if (input.method !== 'HEAD') return this.response(405);
    return this.response(200, {
      'cache-control': stored.cacheControl,
      'content-length': String(stored.body.length),
      'content-type': stored.contentType,
      etag: `"${stored.contentHash}"`,
      'last-modified': stored.lastModified.toUTCString(),
      'x-amz-meta-smart-fitness-sha256': stored.contentHash,
    });
  }

  hasObject(objectKey: string): boolean {
    return this.objects.has(objectKey);
  }

  private listResponse(target: URL): S3CompatibleHttpResponse {
    const prefix = target.searchParams.get('prefix');
    if (!prefix || target.searchParams.get('encoding-type') !== 'url') {
      return this.response(400);
    }
    const token = target.searchParams.get('continuation-token');
    const start = token ? Number(token.replace('page-', '')) : 0;
    if (!Number.isInteger(start) || start < 0) return this.response(400);
    const keys = [...this.objects.keys()]
      .filter((key) => key.startsWith(prefix))
      .sort();
    const page = keys.slice(start, start + this.pageSize);
    const nextStart = start + page.length;
    const truncated = nextStart < keys.length;
    const contents = page
      .map(
        (key) =>
          `<Contents><Key>${encodeURIComponent(key)}</Key><Size>${this.objects.get(key)?.body.length ?? 0}</Size></Contents>`,
      )
      .join('');
    const body = Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">` +
        `<Name>${BUCKET}</Name>` +
        `<Prefix>${encodeURIComponent(prefix)}</Prefix>` +
        `<EncodingType>url</EncodingType>` +
        `<KeyCount>${page.length}</KeyCount>` +
        `<MaxKeys>64</MaxKeys>` +
        `<IsTruncated>${truncated}</IsTruncated>` +
        contents +
        (truncated
          ? `<NextContinuationToken>${xmlEscape(`page-${nextStart}`)}</NextContinuationToken>`
          : '') +
        `</ListBucketResult>`,
    );
    return this.response(200, { 'content-type': 'application/xml' }, body);
  }

  private response(
    status: number,
    headers: Readonly<Record<string, string>> = {},
    body: Uint8Array = new Uint8Array(),
  ): S3CompatibleHttpResponse {
    return { status, headers, body: Buffer.from(body) };
  }
}

type DeliveryHarness = {
  provider: ManagedMediaDeliveryProvider;
  hasObject(objectKey: string): Promise<boolean>;
};

const memoryHarness = (): DeliveryHarness => {
  const provider = new DeterministicMemoryMediaDeliveryProvider(
    'https://media.example.test',
  );
  return {
    provider,
    hasObject: async (objectKey) => provider.hasImmutableObject(objectKey),
  };
};

const s3Harness = (
  pageSize = 64,
): DeliveryHarness & { transport: DeterministicDeliveryS3Transport } => {
  const transport = new DeterministicDeliveryS3Transport(pageSize);
  const provider = new S3CompatibleMediaDeliveryProvider({
    endpointUrl: 'https://storage.example.test',
    region: 'test-region-1',
    bucket: BUCKET,
    publicBaseUrl: 'https://media.example.test',
    credentials: {
      accessKeyId: 'configured-access-key',
      secretAccessKey: 'configured-secret-key',
    },
    timeoutMs: 10_000,
    transport,
    now: () => FIXED_NOW,
  });
  return {
    provider,
    transport,
    hasObject: async (objectKey) => transport.hasObject(objectKey),
  };
};

const createInput = (
  assetId: string,
  variantName: string,
  value: string,
): PutImmutableMediaObjectInput => {
  const body = Buffer.from(value);
  const contentHash = hashManagedMediaBody(body);
  return {
    objectKey: buildManagedMediaVariantObjectKey({
      assetId,
      variantName,
      contentHash,
    }),
    contentType: 'image/jpeg',
    body,
    contentHash,
    cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
    createdAt: FIXED_NOW,
  };
};

const defineDeliveryConformance = (
  name: string,
  createHarness: () => DeliveryHarness,
): void => {
  describe(name, () => {
    it('publishes immutable metadata and trusted public URLs', async () => {
      const harness = createHarness();
      const input = createInput(FIRST_ASSET_ID, 'avatar_64', 'jpeg-64');

      const first = await harness.provider.putImmutableObject(input);
      const replay = await harness.provider.putImmutableObject(input);

      expect(first).toEqual(replay);
      expect(
        await harness.provider.headImmutableObject(input.objectKey),
      ).toEqual(first);
      expect(harness.provider.buildPublicUrl(input.objectKey)).toBe(
        `https://media.example.test/${input.objectKey}`,
      );
      expect(await harness.hasObject(input.objectKey)).toBe(true);

      await expect(
        harness.provider.putImmutableObject({
          ...input,
          body: Buffer.from('other-jpeg'),
          contentHash: hashManagedMediaBody(Buffer.from('other-jpeg')),
        }),
      ).rejects.toThrow();
    });

    it('deletes only exact objects under a canonical asset prefix', async () => {
      const harness = createHarness();
      const first = createInput(FIRST_ASSET_ID, 'avatar_64', 'jpeg-64');
      const second = createInput(FIRST_ASSET_ID, 'avatar_128', 'jpeg-128');
      const foreign = createInput(SECOND_ASSET_ID, 'avatar_64', 'foreign');
      await harness.provider.putImmutableObject(first);
      await harness.provider.putImmutableObject(second);
      await harness.provider.putImmutableObject(foreign);

      await expect(
        harness.provider.deleteImmutableObjectsByPrefix(
          buildManagedMediaAssetPrefix(FIRST_ASSET_ID),
        ),
      ).resolves.toBe(2);
      expect(await harness.hasObject(first.objectKey)).toBe(false);
      expect(await harness.hasObject(second.objectKey)).toBe(false);
      expect(await harness.hasObject(foreign.objectKey)).toBe(true);
      await harness.provider.deleteImmutableObject(first.objectKey);
    });

    it('fails closed on mutable bytes and noncanonical prefixes', async () => {
      const harness = createHarness();
      const input = createInput(FIRST_ASSET_ID, 'avatar_64', 'jpeg-64');
      await expect(
        harness.provider.putImmutableObject({
          ...input,
          contentHash: 'a'.repeat(64),
        }),
      ).rejects.toThrow();
      await expect(
        harness.provider.deleteImmutableObjectsByPrefix(
          'public/social-media/v1/not-an-asset/',
        ),
      ).rejects.toThrow('prefix');
    });
  });
};

defineDeliveryConformance('memory immutable delivery', memoryHarness);
defineDeliveryConformance('S3-compatible immutable delivery', s3Harness);

describe('S3-compatible immutable delivery recovery', () => {
  it('paginates bounded prefix cleanup and retries partial deletion safely', async () => {
    const harness = s3Harness(1);
    const first = createInput(FIRST_ASSET_ID, 'avatar_64', 'jpeg-64');
    const second = createInput(FIRST_ASSET_ID, 'avatar_128', 'jpeg-128');
    await harness.provider.putImmutableObject(first);
    await harness.provider.putImmutableObject(second);

    harness.transport.failNextDelete();
    await expect(
      harness.provider.deleteImmutableObjectsByPrefix(
        buildManagedMediaAssetPrefix(FIRST_ASSET_ID),
      ),
    ).rejects.toThrow('deletion');
    await expect(
      harness.provider.deleteImmutableObjectsByPrefix(
        buildManagedMediaAssetPrefix(FIRST_ASSET_ID),
      ),
    ).resolves.toBe(2);

    const listRequests = harness.transport.requests.filter(
      (request) =>
        request.method === 'GET' && request.url.includes('list-type=2'),
    );
    expect(listRequests.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(harness.transport.requests)).not.toContain(
      'configured-secret-key',
    );
    expect(
      harness.transport.requests.some(
        (request) => request.headers['x-amz-acl'] !== undefined,
      ),
    ).toBe(false);
  });
});
