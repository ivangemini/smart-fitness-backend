import { createHash } from 'node:crypto';

import {
  assertPrivateObjectKey,
  assertPrivateQuarantineObjectKey,
  type CreateSignedPrivateUploadInput,
  type PrivateObjectMetadata,
  type PrivateObjectStorageProvider,
  type PrivateStoredObject,
  type PutPrivateObjectInput,
  type SignedPrivateUpload,
} from './contracts.js';

type UploadGrant = CreateSignedPrivateUploadInput & {
  token: string;
};

type StoredObjectEntry = {
  metadata: PrivateObjectMetadata;
  body: Buffer;
};

const normalizeHeaders = (
  headers: Readonly<Record<string, string>>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );

const buildToken = (input: CreateSignedPrivateUploadInput): string =>
  createHash('sha256')
    .update(
      `${input.objectKey}\n${input.contentType}\n${input.contentLength}\n${input.expiresAt.toISOString()}`,
    )
    .digest('hex');

const buildMetadata = (
  objectKey: string,
  contentType: string,
  body: Buffer,
  createdAt: Date,
): PrivateObjectMetadata => ({
  objectKey,
  contentType,
  contentLength: body.length,
  etag: createHash('sha256').update(body).digest('hex'),
  createdAt,
});

export class DeterministicMemoryObjectStorageProvider implements PrivateObjectStorageProvider {
  private readonly grants = new Map<string, UploadGrant>();
  private readonly objects = new Map<string, StoredObjectEntry>();
  readonly deletedObjectKeys: string[] = [];

  async createSignedPrivateUpload(
    input: CreateSignedPrivateUploadInput,
  ): Promise<SignedPrivateUpload> {
    assertPrivateQuarantineObjectKey(input.objectKey);
    if (!Number.isInteger(input.contentLength) || input.contentLength < 1) {
      throw new Error(
        'Signed upload content length must be a positive integer',
      );
    }
    const token = buildToken(input);
    this.grants.set(token, { ...input, token });
    return {
      method: 'PUT',
      url: `memory://private-upload/${token}`,
      headers: {
        'content-type': input.contentType,
        'content-length': String(input.contentLength),
        'x-smart-fitness-upload-scope': 'private-quarantine-v1',
      },
      expiresAt: input.expiresAt,
    };
  }

  async putSignedUpload(
    signedUpload: SignedPrivateUpload,
    body: Buffer,
    options: {
      headers?: Readonly<Record<string, string>>;
      now?: Date;
    } = {},
  ): Promise<void> {
    const token = signedUpload.url.replace('memory://private-upload/', '');
    const grant = this.grants.get(token);
    if (!grant || signedUpload.method !== 'PUT') {
      throw new Error('Signed upload grant is invalid');
    }
    const now = options.now ?? new Date();
    if (grant.expiresAt <= now) {
      throw new Error('Signed upload grant has expired');
    }
    const headers = normalizeHeaders(options.headers ?? signedUpload.headers);
    if (
      headers['content-type'] !== grant.contentType ||
      headers['content-length'] !== String(grant.contentLength) ||
      headers['x-smart-fitness-upload-scope'] !== 'private-quarantine-v1'
    ) {
      throw new Error('Signed upload headers do not match the grant');
    }
    if (body.length !== grant.contentLength) {
      throw new Error('Signed upload body length does not match the grant');
    }
    const storedBody = Buffer.from(body);
    this.objects.set(grant.objectKey, {
      metadata: buildMetadata(
        grant.objectKey,
        grant.contentType,
        storedBody,
        now,
      ),
      body: storedBody,
    });
  }

  async putPrivateObject(
    input: PutPrivateObjectInput,
  ): Promise<PrivateObjectMetadata> {
    assertPrivateObjectKey(input.objectKey);
    if (!input.contentType.trim() || input.body.length < 1) {
      throw new Error('Private object content is invalid');
    }
    const body = Buffer.from(input.body);
    const metadata = buildMetadata(
      input.objectKey,
      input.contentType,
      body,
      input.createdAt ?? new Date(),
    );
    const existing = this.objects.get(input.objectKey);
    if (existing && existing.metadata.etag !== metadata.etag) {
      throw new Error(
        'Immutable private object key already contains other data',
      );
    }
    if (!existing) this.objects.set(input.objectKey, { metadata, body });
    return { ...(existing?.metadata ?? metadata) };
  }

  async headPrivateObject(
    objectKey: string,
  ): Promise<PrivateObjectMetadata | null> {
    assertPrivateObjectKey(objectKey);
    const entry = this.objects.get(objectKey);
    return entry ? { ...entry.metadata } : null;
  }

  async getPrivateObject(
    objectKey: string,
    maxBytes: number,
  ): Promise<PrivateStoredObject | null> {
    assertPrivateObjectKey(objectKey);
    const entry = this.objects.get(objectKey);
    if (!entry) return null;
    if (entry.body.length > maxBytes) {
      throw new Error('Private object exceeds the bounded read limit');
    }
    return {
      metadata: { ...entry.metadata },
      body: Buffer.from(entry.body),
    };
  }

  async deletePrivateObject(objectKey: string): Promise<void> {
    assertPrivateObjectKey(objectKey);
    this.objects.delete(objectKey);
    this.deletedObjectKeys.push(objectKey);
  }

  hasPrivateObject(objectKey: string): boolean {
    return this.objects.has(objectKey);
  }
}
