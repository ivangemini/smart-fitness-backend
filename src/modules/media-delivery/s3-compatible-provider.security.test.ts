import { describe, expect, it } from 'vitest';

import type {
  S3CompatibleHttpResponse,
  S3CompatibleHttpTransport,
} from '../s3-compatible/index.js';
import {
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
  buildManagedMediaAssetPrefix,
  buildManagedMediaVariantObjectKey,
} from './contracts.js';
import { S3CompatibleMediaDeliveryProvider } from './s3-compatible-provider.js';

const assetId = '11111111-1111-4111-8111-111111111111';
const contentHash = 'a'.repeat(64);
const objectKey = buildManagedMediaVariantObjectKey({
  assetId,
  variantName: 'avatar_64',
  contentHash,
});

class SequenceTransport implements S3CompatibleHttpTransport {
  constructor(private readonly responses: S3CompatibleHttpResponse[]) {}

  async request(): Promise<S3CompatibleHttpResponse> {
    const response = this.responses.shift();
    if (!response) throw new Error('Unexpected delivery transport request');
    return response;
  }
}

const createProvider = (
  responses: S3CompatibleHttpResponse[],
  publicBaseUrl = 'https://media.example.test',
): S3CompatibleMediaDeliveryProvider =>
  new S3CompatibleMediaDeliveryProvider({
    endpointUrl: 'https://storage.example.test',
    region: 'test-region-1',
    bucket: 'public-media-test',
    publicBaseUrl,
    credentials: {
      accessKeyId: 'configured-access-key',
      secretAccessKey: 'configured-secret-key',
    },
    timeoutMs: 10_000,
    transport: new SequenceTransport(responses),
    now: () => new Date('2026-08-02T12:34:56.000Z'),
  });

const validHead = (
  overrides: Readonly<Record<string, string>> = {},
): S3CompatibleHttpResponse => ({
  status: 200,
  headers: {
    'cache-control': MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
    'content-length': '4',
    'content-type': 'image/jpeg',
    'last-modified': 'Sun, 02 Aug 2026 12:34:56 GMT',
    'x-amz-meta-smart-fitness-sha256': contentHash,
    ...overrides,
  },
  body: Buffer.alloc(0),
});

describe('S3-compatible immutable delivery security boundary', () => {
  it('rejects public base URLs with paths, credentials, query, or non-HTTPS', () => {
    for (const value of [
      'http://media.example.test',
      'https://user@media.example.test',
      'https://media.example.test/internal',
      'https://media.example.test?token=value',
    ]) {
      expect(() => createProvider([], value)).toThrow('public base URL');
    }
  });

  it('fails closed on mutable cache metadata or a mismatched content hash', async () => {
    await expect(
      createProvider([
        validHead({ 'cache-control': 'no-cache' }),
      ]).headImmutableObject(objectKey),
    ).rejects.toThrow('metadata');
    await expect(
      createProvider([
        validHead({
          'x-amz-meta-smart-fitness-sha256': 'b'.repeat(64),
        }),
      ]).headImmutableObject(objectKey),
    ).rejects.toThrow('metadata');
  });

  it('fails closed on malformed prefix-list provider payloads', async () => {
    const provider = createProvider([
      {
        status: 200,
        headers: { 'content-type': 'application/xml' },
        body: Buffer.from(
          '<ListBucketResult><Key>foreign</Key></ListBucketResult>',
        ),
      },
    ]);

    await expect(
      provider.deleteImmutableObjectsByPrefix(
        buildManagedMediaAssetPrefix(assetId),
      ),
    ).rejects.toThrow('list response');
  });
});
