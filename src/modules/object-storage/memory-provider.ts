import { createHash } from 'node:crypto';

import {
  assertPrivateQuarantineObjectKey,
  type CreateSignedPrivateUploadInput,
  type PrivateObjectMetadata,
  type PrivateObjectStorageProvider,
  type PrivateStoredObject,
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
      metadata: {
        objectKey: grant.objectKey,
        contentType: grant.contentType,
        contentLength: storedBody.length,
        etag: createHash('sha256').update(storedBody).digest('hex'),
        createdAt: now,
      },
      body: storedBody,
    });
  }

  async headPrivateObject(
    objectKey: string,
  ): Promise<PrivateObjectMetadata | null> {
    assertPrivateQuarantineObjectKey(objectKey);
    const entry = this.objects.get(objectKey);
    return entry ? { ...entry.metadata } : null;
  }

  async getPrivateObject(
    objectKey: string,
    maxBytes: number,
  ): Promise<PrivateStoredObject | null> {
    assertPrivateQuarantineObjectKey(objectKey);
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
    assertPrivateQuarantineObjectKey(objectKey);
    this.objects.delete(objectKey);
    this.deletedObjectKeys.push(objectKey);
  }

  hasPrivateObject(objectKey: string): boolean {
    return this.objects.has(objectKey);
  }
}
