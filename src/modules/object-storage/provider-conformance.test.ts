import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import type {
  S3CompatibleHttpRequest,
  S3CompatibleHttpResponse,
  S3CompatibleHttpTransport,
} from '../s3-compatible/index.js';
import type {
  PrivateObjectStorageProvider,
  SignedPrivateUpload,
} from './contracts.js';
import { DeterministicMemoryObjectStorageProvider } from './memory-provider.js';
import { S3CompatiblePrivateObjectStorageProvider } from './s3-compatible-provider.js';

const FIXED_NOW = new Date('2026-08-02T12:34:56.000Z');
const PRIVATE_BUCKET = 'private-media-test';

const hashBody = (body: Buffer): string =>
  createHash('sha256').update(body).digest('hex');

type StoredObject = {
  body: Buffer;
  contentType: string;
  etag: string;
  lastModified: Date;
  sha256: string | null;
};

class DeterministicS3Transport implements S3CompatibleHttpTransport {
  private readonly objects = new Map<string, StoredObject>();
  readonly requests: S3CompatibleHttpRequest[] = [];

  constructor(private readonly now: () => Date) {}

  async request(
    input: S3CompatibleHttpRequest,
  ): Promise<S3CompatibleHttpResponse> {
    this.requests.push({
      ...input,
      headers: { ...input.headers },
      ...(input.body ? { body: Buffer.from(input.body) } : {}),
    });
    const objectKey = this.readObjectKey(input.url);
    if (!input.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ')) {
      return this.response(403);
    }

    if (input.method === 'PUT') {
      const body = input.body;
      if (!body) return this.response(400);
      if (
        input.headers['if-none-match'] === '*' &&
        this.objects.has(objectKey)
      ) {
        return this.response(412);
      }
      const contentType = input.headers['content-type'];
      const contentLength = input.headers['content-length'];
      if (
        !contentType ||
        contentLength !== String(body.length) ||
        input.headers['x-amz-content-sha256'] !== hashBody(body)
      ) {
        return this.response(400);
      }
      const etag = hashBody(body);
      this.objects.set(objectKey, {
        body: Buffer.from(body),
        contentType,
        etag,
        lastModified: this.now(),
        sha256: input.headers['x-amz-meta-smart-fitness-sha256'] ?? null,
      });
      return this.response(200, { etag: `"${etag}"` });
    }

    if (input.method === 'DELETE') {
      this.objects.delete(objectKey);
      return this.response(204);
    }

    const stored = this.objects.get(objectKey);
    if (!stored) return this.response(404);
    const headers = this.metadataHeaders(stored);
    if (input.method === 'HEAD') return this.response(200, headers);
    return this.response(200, headers, stored.body);
  }

  async completePresignedUpload(
    upload: SignedPrivateUpload,
    body: Buffer,
    now = this.now(),
  ): Promise<void> {
    const target = new URL(upload.url);
    const signedHeaders =
      target.searchParams.get('X-Amz-SignedHeaders')?.split(';') ?? [];
    const amzDate = target.searchParams.get('X-Amz-Date');
    const expires = Number(target.searchParams.get('X-Amz-Expires'));
    const signature = target.searchParams.get('X-Amz-Signature');
    if (
      upload.method !== 'PUT' ||
      !amzDate ||
      !Number.isInteger(expires) ||
      !signature ||
      !/^[0-9a-f]{64}$/u.test(signature)
    ) {
      throw new Error('Presigned S3 upload is invalid');
    }
    const signedAt = new Date(
      `${amzDate.slice(0, 4)}-${amzDate.slice(4, 6)}-${amzDate.slice(
        6,
        8,
      )}T${amzDate.slice(9, 11)}:${amzDate.slice(11, 13)}:${amzDate.slice(
        13,
        15,
      )}.000Z`,
    );
    if (
      Number.isNaN(signedAt.getTime()) ||
      signedAt.getTime() + expires * 1000 <= now.getTime()
    ) {
      throw new Error('Presigned S3 upload has expired');
    }
    for (const header of signedHeaders) {
      if (header !== 'host' && upload.headers[header] === undefined) {
        throw new Error('Presigned S3 upload header is missing');
      }
    }
    if (
      upload.headers['content-length'] !== String(body.length) ||
      !upload.headers['content-type'] ||
      upload.headers['x-amz-meta-smart-fitness-upload-scope'] !==
        'private-quarantine-v1'
    ) {
      throw new Error('Presigned S3 upload scope is invalid');
    }
    const objectKey = this.readObjectKey(upload.url);
    const etag = hashBody(body);
    this.objects.set(objectKey, {
      body: Buffer.from(body),
      contentType: upload.headers['content-type'],
      etag,
      lastModified: now,
      sha256: null,
    });
  }

  hasObject(objectKey: string): boolean {
    return this.objects.has(objectKey);
  }

  private readObjectKey(url: string): string {
    const pathSegments = new URL(url).pathname.split('/').filter(Boolean);
    const [bucket, ...objectSegments] = pathSegments;
    if (bucket !== PRIVATE_BUCKET || objectSegments.length === 0) {
      throw new Error('Unexpected deterministic S3 request path');
    }
    return objectSegments.map((value) => decodeURIComponent(value)).join('/');
  }

  private metadataHeaders(stored: StoredObject): Record<string, string> {
    return {
      'content-length': String(stored.body.length),
      'content-type': stored.contentType,
      etag: `"${stored.etag}"`,
      'last-modified': stored.lastModified.toUTCString(),
      ...(stored.sha256
        ? { 'x-amz-meta-smart-fitness-sha256': stored.sha256 }
        : {}),
    };
  }

  private response(
    status: number,
    headers: Readonly<Record<string, string>> = {},
    body: Uint8Array = new Uint8Array(),
  ): S3CompatibleHttpResponse {
    return { status, headers, body: Buffer.from(body) };
  }
}

type ProviderHarness = {
  provider: PrivateObjectStorageProvider;
  completeUpload(upload: SignedPrivateUpload, body: Buffer): Promise<void>;
};

const memoryHarness = (): ProviderHarness => {
  const provider = new DeterministicMemoryObjectStorageProvider();
  return {
    provider,
    completeUpload: (upload, body) =>
      provider.putSignedUpload(upload, body, { now: FIXED_NOW }),
  };
};

const s3Harness = (): ProviderHarness & {
  transport: DeterministicS3Transport;
} => {
  const transport = new DeterministicS3Transport(() => FIXED_NOW);
  const provider = new S3CompatiblePrivateObjectStorageProvider({
    endpointUrl: 'https://storage.example.test',
    region: 'test-region-1',
    bucket: PRIVATE_BUCKET,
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
    completeUpload: (upload, body) =>
      transport.completePresignedUpload(upload, body),
  };
};

const defineProviderConformance = (
  name: string,
  createHarness: () => ProviderHarness,
): void => {
  describe(name, () => {
    it('binds signed uploads to the private quarantine scope', async () => {
      const harness = createHarness();
      const objectKey = 'private/quarantine/v1/user/asset/source';
      const body = Buffer.from('private-image');
      const upload = await harness.provider.createSignedPrivateUpload({
        objectKey,
        contentType: 'image/jpeg',
        contentLength: body.length,
        expiresAt: new Date('2026-08-02T12:44:56.000Z'),
      });

      expect(upload.method).toBe('PUT');
      expect(upload.headers['content-length']).toBe(String(body.length));
      expect(upload.headers['content-type']).toBe('image/jpeg');
      await harness.completeUpload(upload, body);

      expect(await harness.provider.headPrivateObject(objectKey)).toMatchObject(
        {
          objectKey,
          contentType: 'image/jpeg',
          contentLength: body.length,
        },
      );
      expect(
        (await harness.provider.getPrivateObject(objectKey, body.length))?.body,
      ).toEqual(body);
    });

    it('keeps direct private writes immutable and replay-safe', async () => {
      const harness = createHarness();
      const body = Buffer.from('normalized-private-master');
      const objectKey = `private/moderation/v1/user/asset/${hashBody(
        body,
      )}.jpg`;
      const first = await harness.provider.putPrivateObject({
        objectKey,
        contentType: 'image/jpeg',
        body,
        createdAt: FIXED_NOW,
      });
      const replay = await harness.provider.putPrivateObject({
        objectKey,
        contentType: 'image/jpeg',
        body,
      });

      expect(replay).toEqual(first);
      await expect(
        harness.provider.putPrivateObject({
          objectKey,
          contentType: 'image/jpeg',
          body: Buffer.from('different-private-master'),
        }),
      ).rejects.toThrow('Immutable private object key');
    });

    it('enforces bounded reads and idempotent deletion', async () => {
      const harness = createHarness();
      const objectKey = 'private/quarantine/v1/user/asset/source';
      const body = Buffer.alloc(8, 1);
      const upload = await harness.provider.createSignedPrivateUpload({
        objectKey,
        contentType: 'image/png',
        contentLength: body.length,
        expiresAt: new Date('2026-08-02T12:44:56.000Z'),
      });
      await harness.completeUpload(upload, body);

      await expect(
        harness.provider.getPrivateObject(objectKey, body.length - 1),
      ).rejects.toThrow('bounded read');
      await harness.provider.deletePrivateObject(objectKey);
      await harness.provider.deletePrivateObject(objectKey);
      expect(await harness.provider.headPrivateObject(objectKey)).toBeNull();
    });

    it('rejects foreign or unsafe object namespaces', async () => {
      const harness = createHarness();
      await expect(
        harness.provider.createSignedPrivateUpload({
          objectKey: 'public/foreign/source',
          contentType: 'image/jpeg',
          contentLength: 1,
          expiresAt: new Date('2026-08-02T12:44:56.000Z'),
        }),
      ).rejects.toThrow('private quarantine');
    });
  });
};

defineProviderConformance('memory private object storage', memoryHarness);
defineProviderConformance('S3-compatible private object storage', s3Harness);

describe('S3-compatible private object storage isolation', () => {
  it('uses conditional signed requests without exposing the secret', async () => {
    const harness = s3Harness();
    const body = Buffer.from('normalized-private-master');
    const objectKey = `private/moderation/v1/user/asset/${hashBody(body)}.jpg`;

    await harness.provider.putPrivateObject({
      objectKey,
      contentType: 'image/jpeg',
      body,
    });

    const put = harness.transport.requests.find(
      (request) => request.method === 'PUT',
    );
    expect(put?.headers['if-none-match']).toBe('*');
    expect(put?.headers.authorization).toContain('SignedHeaders=');
    expect(JSON.stringify(harness.transport.requests)).not.toContain(
      'configured-secret-key',
    );
    expect(harness.transport.hasObject(objectKey)).toBe(true);
  });
});
