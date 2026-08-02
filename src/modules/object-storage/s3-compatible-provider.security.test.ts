import { describe, expect, it } from 'vitest';

import type {
  S3CompatibleHttpRequest,
  S3CompatibleHttpResponse,
  S3CompatibleHttpTransport,
} from '../s3-compatible/index.js';
import { S3CompatiblePrivateObjectStorageProvider } from './s3-compatible-provider.js';

const objectKey = 'private/quarantine/v1/user/asset/source';

class SequenceTransport implements S3CompatibleHttpTransport {
  constructor(private readonly responses: S3CompatibleHttpResponse[]) {}

  async request(
    _input: S3CompatibleHttpRequest,
  ): Promise<S3CompatibleHttpResponse> {
    const response = this.responses.shift();
    if (!response) throw new Error('Unexpected S3 transport call');
    return response;
  }
}

const createProvider = (
  responses: S3CompatibleHttpResponse[],
): S3CompatiblePrivateObjectStorageProvider =>
  new S3CompatiblePrivateObjectStorageProvider({
    endpointUrl: 'https://storage.example.test',
    region: 'test-region-1',
    bucket: 'private-media-test',
    credentials: {
      accessKeyId: 'configured-access-key',
      secretAccessKey: 'configured-secret-key',
    },
    timeoutMs: 10_000,
    transport: new SequenceTransport(responses),
    now: () => new Date('2026-08-02T12:34:56.000Z'),
  });

const headResponse = (
  overrides: Readonly<Record<string, string>> = {},
): S3CompatibleHttpResponse => ({
  status: 200,
  headers: {
    'content-length': '4',
    'content-type': 'image/jpeg',
    etag: '"expected-etag"',
    'last-modified': 'Sun, 02 Aug 2026 12:34:56 GMT',
    ...overrides,
  },
  body: Buffer.alloc(0),
});

describe('S3-compatible private storage response validation', () => {
  it('fails closed on malformed object metadata', async () => {
    const provider = createProvider([
      headResponse({ 'content-length': 'not-a-number' }),
    ]);

    await expect(provider.headPrivateObject(objectKey)).rejects.toThrow(
      'content length',
    );
  });

  it('fails closed when a bounded GET has the wrong body length', async () => {
    const provider = createProvider([
      headResponse(),
      {
        status: 200,
        headers: {},
        body: Buffer.from('bad'),
      },
    ]);

    await expect(provider.getPrivateObject(objectKey, 4)).rejects.toThrow(
      'response length',
    );
  });

  it('fails closed when stored checksum metadata does not match the body', async () => {
    const provider = createProvider([
      headResponse({
        'x-amz-meta-smart-fitness-sha256':
          'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      }),
      {
        status: 200,
        headers: {},
        body: Buffer.from('data'),
      },
    ]);

    await expect(provider.getPrivateObject(objectKey, 4)).rejects.toThrow(
      'checksum',
    );
  });

  it('returns missing without exposing an object key or provider response', async () => {
    const provider = createProvider([
      { status: 404, headers: {}, body: Buffer.from('provider details') },
    ]);

    await expect(provider.headPrivateObject(objectKey)).resolves.toBeNull();
  });
});
