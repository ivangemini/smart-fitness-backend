import { createHash } from 'node:crypto';

import {
  NodeS3CompatibleHttpTransport,
  S3_COMPATIBLE_MAX_ERROR_BODY_BYTES,
  createS3AuthorizedRequest,
  createS3PresignedRequest,
  validateS3CompatibleClientConfig,
  type S3CompatibleClientConfig,
  type S3CompatibleHttpTransport,
} from '../s3-compatible/index.js';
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

const PRIVATE_UPLOAD_SCOPE_HEADER =
  'x-amz-meta-smart-fitness-upload-scope' as const;
const PRIVATE_UPLOAD_SCOPE = 'private-quarantine-v1' as const;
const PRIVATE_SHA256_HEADER = 'x-amz-meta-smart-fitness-sha256' as const;
const MAX_PRIVATE_READ_BYTES = 64 * 1024 * 1024;
const SHA256_PATTERN = /^[0-9a-f]{64}$/u;

export type S3CompatiblePrivateObjectStorageOptions =
  S3CompatibleClientConfig & {
    transport?: S3CompatibleHttpTransport;
    now?: () => Date;
  };

type DetailedPrivateObjectMetadata = PrivateObjectMetadata & {
  sha256: string | null;
};

const hashBody = (body: Buffer): string =>
  createHash('sha256').update(body).digest('hex');

const assertHeaderValue = (value: string, label: string): void => {
  if (!value.trim() || /[\r\n]/u.test(value) || value.length > 512) {
    throw new Error(`${label} is invalid`);
  }
};

const parsePositiveIntegerHeader = (
  value: string | undefined,
  label: string,
): number => {
  if (!value || !/^\d+$/u.test(value)) {
    throw new Error(`${label} is invalid`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`${label} is invalid`);
  }
  return parsed;
};

const parseCreatedAt = (value: string | undefined): Date => {
  if (!value)
    throw new Error('Private object last-modified metadata is missing');
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Private object last-modified metadata is invalid');
  }
  return parsed;
};

const parseEtag = (value: string | undefined): string => {
  if (!value?.trim()) throw new Error('Private object ETag is missing');
  const trimmed = value.trim();
  return trimmed.startsWith('"') && trimmed.endsWith('"')
    ? trimmed.slice(1, -1)
    : trimmed;
};

const parseSha256 = (value: string | undefined): string | null => {
  if (value === undefined) return null;
  if (!SHA256_PATTERN.test(value)) {
    throw new Error('Private object SHA-256 metadata is invalid');
  }
  return value;
};

const toPublicMetadata = (
  metadata: DetailedPrivateObjectMetadata,
): PrivateObjectMetadata => ({
  objectKey: metadata.objectKey,
  contentType: metadata.contentType,
  contentLength: metadata.contentLength,
  etag: metadata.etag,
  createdAt: metadata.createdAt,
});

const isSuccess = (status: number): boolean => status >= 200 && status < 300;

export class S3CompatiblePrivateObjectStorageProvider implements PrivateObjectStorageProvider {
  private readonly config: S3CompatibleClientConfig;
  private readonly transport: S3CompatibleHttpTransport;
  private readonly now: () => Date;

  constructor(options: S3CompatiblePrivateObjectStorageOptions) {
    this.config = {
      endpointUrl: options.endpointUrl,
      region: options.region,
      bucket: options.bucket,
      credentials: options.credentials,
      timeoutMs: options.timeoutMs,
    };
    validateS3CompatibleClientConfig(this.config);
    this.transport = options.transport ?? new NodeS3CompatibleHttpTransport();
    this.now = options.now ?? (() => new Date());
  }

  async createSignedPrivateUpload(
    input: CreateSignedPrivateUploadInput,
  ): Promise<SignedPrivateUpload> {
    assertPrivateQuarantineObjectKey(input.objectKey);
    assertHeaderValue(input.contentType, 'Signed upload content type');
    if (!Number.isSafeInteger(input.contentLength) || input.contentLength < 1) {
      throw new Error(
        'Signed upload content length must be a positive integer',
      );
    }
    const signed = createS3PresignedRequest({
      config: this.config,
      method: 'PUT',
      objectKey: input.objectKey,
      headers: {
        'content-length': String(input.contentLength),
        'content-type': input.contentType,
        [PRIVATE_UPLOAD_SCOPE_HEADER]: PRIVATE_UPLOAD_SCOPE,
      },
      expiresAt: input.expiresAt,
      now: this.now(),
    });
    return {
      method: 'PUT',
      url: signed.url,
      headers: signed.headers,
      expiresAt: signed.expiresAt,
    };
  }

  async putPrivateObject(
    input: PutPrivateObjectInput,
  ): Promise<PrivateObjectMetadata> {
    assertPrivateObjectKey(input.objectKey);
    assertHeaderValue(input.contentType, 'Private object content type');
    if (input.body.length < 1 || input.body.length > MAX_PRIVATE_READ_BYTES) {
      throw new Error('Private object content is invalid');
    }
    const contentHash = hashBody(input.body);
    const existing = await this.headDetailed(input.objectKey);
    if (existing) {
      if (await this.matchesExisting(existing, input.body, input.contentType)) {
        return toPublicMetadata(existing);
      }
      throw new Error(
        'Immutable private object key already contains other data',
      );
    }

    const request = createS3AuthorizedRequest({
      config: this.config,
      method: 'PUT',
      objectKey: input.objectKey,
      headers: {
        'content-length': String(input.body.length),
        'content-type': input.contentType,
        'if-none-match': '*',
        [PRIVATE_SHA256_HEADER]: contentHash,
      },
      payloadHash: contentHash,
      now: this.now(),
    });
    const response = await this.transport.request({
      method: 'PUT',
      url: request.url,
      headers: request.headers,
      body: input.body,
      timeoutMs: this.config.timeoutMs,
      maxResponseBytes: S3_COMPATIBLE_MAX_ERROR_BODY_BYTES,
    });
    if (response.status === 409 || response.status === 412) {
      const raced = await this.headDetailed(input.objectKey);
      if (
        raced &&
        (await this.matchesExisting(raced, input.body, input.contentType))
      ) {
        return toPublicMetadata(raced);
      }
      throw new Error(
        'Immutable private object key already contains other data',
      );
    }
    if (!isSuccess(response.status)) {
      throw new Error('S3-compatible private object write failed');
    }
    return {
      objectKey: input.objectKey,
      contentType: input.contentType,
      contentLength: input.body.length,
      etag: response.headers.etag
        ? parseEtag(response.headers.etag)
        : contentHash,
      createdAt: input.createdAt ?? this.now(),
    };
  }

  async headPrivateObject(
    objectKey: string,
  ): Promise<PrivateObjectMetadata | null> {
    assertPrivateObjectKey(objectKey);
    const metadata = await this.headDetailed(objectKey);
    return metadata ? toPublicMetadata(metadata) : null;
  }

  async getPrivateObject(
    objectKey: string,
    maxBytes: number,
  ): Promise<PrivateStoredObject | null> {
    assertPrivateObjectKey(objectKey);
    if (
      !Number.isSafeInteger(maxBytes) ||
      maxBytes < 1 ||
      maxBytes > MAX_PRIVATE_READ_BYTES
    ) {
      throw new Error('Private object bounded read limit is invalid');
    }
    const metadata = await this.headDetailed(objectKey);
    if (!metadata) return null;
    if (metadata.contentLength > maxBytes) {
      throw new Error('Private object exceeds the bounded read limit');
    }
    const request = createS3AuthorizedRequest({
      config: this.config,
      method: 'GET',
      objectKey,
      now: this.now(),
    });
    const response = await this.transport.request({
      method: 'GET',
      url: request.url,
      headers: request.headers,
      timeoutMs: this.config.timeoutMs,
      maxResponseBytes: maxBytes,
    });
    if (response.status === 404) return null;
    if (!isSuccess(response.status)) {
      throw new Error('S3-compatible private object read failed');
    }
    if (response.body.length !== metadata.contentLength) {
      throw new Error('Private object response length is invalid');
    }
    if (metadata.sha256 && hashBody(response.body) !== metadata.sha256) {
      throw new Error('Private object response checksum is invalid');
    }
    return {
      metadata: toPublicMetadata(metadata),
      body: Buffer.from(response.body),
    };
  }

  async deletePrivateObject(objectKey: string): Promise<void> {
    assertPrivateObjectKey(objectKey);
    const request = createS3AuthorizedRequest({
      config: this.config,
      method: 'DELETE',
      objectKey,
      now: this.now(),
    });
    const response = await this.transport.request({
      method: 'DELETE',
      url: request.url,
      headers: request.headers,
      timeoutMs: this.config.timeoutMs,
      maxResponseBytes: S3_COMPATIBLE_MAX_ERROR_BODY_BYTES,
    });
    if (response.status !== 404 && !isSuccess(response.status)) {
      throw new Error('S3-compatible private object deletion failed');
    }
  }

  private async headDetailed(
    objectKey: string,
  ): Promise<DetailedPrivateObjectMetadata | null> {
    const request = createS3AuthorizedRequest({
      config: this.config,
      method: 'HEAD',
      objectKey,
      now: this.now(),
    });
    const response = await this.transport.request({
      method: 'HEAD',
      url: request.url,
      headers: request.headers,
      timeoutMs: this.config.timeoutMs,
      maxResponseBytes: 0,
    });
    if (response.status === 404) return null;
    if (!isSuccess(response.status)) {
      throw new Error('S3-compatible private object metadata read failed');
    }
    const contentType = response.headers['content-type'];
    if (!contentType) throw new Error('Private object content type is missing');
    assertHeaderValue(contentType, 'Private object content type');
    return {
      objectKey,
      contentType,
      contentLength: parsePositiveIntegerHeader(
        response.headers['content-length'],
        'Private object content length',
      ),
      etag: parseEtag(response.headers.etag),
      createdAt: parseCreatedAt(response.headers['last-modified']),
      sha256: parseSha256(response.headers[PRIVATE_SHA256_HEADER]),
    };
  }

  private async matchesExisting(
    metadata: DetailedPrivateObjectMetadata,
    body: Buffer,
    contentType: string,
  ): Promise<boolean> {
    if (
      metadata.contentType !== contentType ||
      metadata.contentLength !== body.length
    ) {
      return false;
    }
    const expectedHash = hashBody(body);
    if (metadata.sha256) return metadata.sha256 === expectedHash;
    const stored = await this.getPrivateObject(metadata.objectKey, body.length);
    return Boolean(stored && hashBody(stored.body) === expectedHash);
  }
}
