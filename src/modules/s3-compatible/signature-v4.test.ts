import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import type { S3CompatibleClientConfig } from './contracts.js';
import {
  createS3AuthorizedRequest,
  createS3PresignedRequest,
  validateS3CompatibleClientConfig,
} from './signature-v4.js';

const config: S3CompatibleClientConfig = {
  endpointUrl: 'https://storage.example.test',
  region: 'test-region-1',
  bucket: 'private-media-test',
  credentials: {
    accessKeyId: 'configured-access-key',
    secretAccessKey: 'configured-secret-key',
  },
  timeoutMs: 10_000,
};

const now = new Date('2026-08-02T12:34:56.000Z');

const hashBody = (body: Buffer): string =>
  createHash('sha256').update(body).digest('hex');

describe('S3-compatible Signature Version 4', () => {
  it('creates an exact deterministic private upload URL', () => {
    const signed = createS3PresignedRequest({
      config,
      method: 'PUT',
      objectKey: 'private/quarantine/v1/user/asset/source',
      headers: {
        'content-length': '13',
        'content-type': 'image/jpeg',
        'x-amz-meta-smart-fitness-upload-scope': 'private-quarantine-v1',
      },
      expiresAt: new Date('2026-08-02T12:44:56.000Z'),
      now,
    });

    expect(signed.url).toBe(
      'https://storage.example.test/private-media-test/private/quarantine/v1/user/asset/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=configured-access-key%2F20260802%2Ftest-region-1%2Fs3%2Faws4_request&X-Amz-Date=20260802T123456Z&X-Amz-Expires=600&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost%3Bx-amz-meta-smart-fitness-upload-scope&X-Amz-Signature=705d7f3d64a79343bcb9d8d7afeecebc791b336096b95f88655b147df76258c4',
    );
    expect(signed.expiresAt).toEqual(new Date('2026-08-02T12:44:56.000Z'));
    expect(signed.headers).toEqual({
      'content-length': '13',
      'content-type': 'image/jpeg',
      'x-amz-meta-smart-fitness-upload-scope': 'private-quarantine-v1',
    });
  });

  it('creates an exact authorization header for immutable private writes', () => {
    const body = Buffer.from('normalized-private-master');
    const contentHash = hashBody(body);
    const signed = createS3AuthorizedRequest({
      config,
      method: 'PUT',
      objectKey: `private/moderation/v1/user/asset/${contentHash}.jpg`,
      headers: {
        'content-length': String(body.length),
        'content-type': 'image/jpeg',
        'if-none-match': '*',
        'x-amz-meta-smart-fitness-sha256': contentHash,
      },
      payloadHash: contentHash,
      now,
    });

    expect(signed.headers.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=configured-access-key/20260802/test-region-1/s3/aws4_request,SignedHeaders=content-length;content-type;host;if-none-match;x-amz-content-sha256;x-amz-date;x-amz-meta-smart-fitness-sha256,Signature=01b46bfd71c1c0a9451a7a911dd4fdf51f92f1b95bf88df9f83e38758e770c7e',
    );
    expect(signed.headers['x-amz-content-sha256']).toBe(contentHash);
    expect(signed.headers['x-amz-date']).toBe('20260802T123456Z');
    expect(signed.headers.host).toBe('storage.example.test');
    expect(JSON.stringify(signed)).not.toContain('configured-secret-key');
  });

  it('signs a deterministic bucket-level ListObjectsV2 query', () => {
    const prefix =
      'public/social-media/v1/11111111-1111-4111-8111-111111111111/';
    const signed = createS3AuthorizedRequest({
      config,
      method: 'GET',
      query: [
        ['encoding-type', 'url'],
        ['list-type', '2'],
        ['max-keys', '64'],
        ['prefix', prefix],
      ],
      now,
    });

    expect(signed.url).toBe(
      'https://storage.example.test/private-media-test?encoding-type=url&list-type=2&max-keys=64&prefix=public%2Fsocial-media%2Fv1%2F11111111-1111-4111-8111-111111111111%2F',
    );
    expect(signed.headers.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=configured-access-key/20260802/test-region-1/s3/aws4_request,SignedHeaders=host;x-amz-content-sha256;x-amz-date,Signature=b32562029e78092dbf17f3d8878f9ba9ea707e78838ae302ee82b5a4457b9902',
    );
  });

  it('rejects unsafe endpoints, object keys, bucket modes, and expiry windows', () => {
    expect(() =>
      validateS3CompatibleClientConfig({
        ...config,
        endpointUrl: 'https://storage.example.test/internal',
      }),
    ).toThrow('endpoint');
    expect(() =>
      validateS3CompatibleClientConfig({
        ...config,
        bucket: 'directory--zone--x-s3',
      }),
    ).toThrow('bucket');
    expect(() =>
      createS3AuthorizedRequest({
        config,
        method: 'HEAD',
        objectKey: '../foreign-object',
        now,
      }),
    ).toThrow('object key');
    expect(() =>
      createS3PresignedRequest({
        config,
        method: 'PUT',
        objectKey: 'private/quarantine/v1/user/asset/source',
        headers: { 'content-type': 'image/jpeg' },
        expiresAt: new Date('2026-08-09T12:34:57.000Z'),
        now,
      }),
    ).toThrow('expiry');
  });
});
