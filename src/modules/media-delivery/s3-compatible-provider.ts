import {
  NodeS3CompatibleHttpTransport,
  S3_COMPATIBLE_MAX_ERROR_BODY_BYTES,
  S3_COMPATIBLE_MAX_LIST_BODY_BYTES,
  S3_LIST_OBJECTS_MAX_KEYS,
  buildS3ListObjectsV2Query,
  createS3AuthorizedRequest,
  parseS3ListObjectsV2Response,
  validateS3CompatibleClientConfig,
  type S3CompatibleClientConfig,
  type S3CompatibleHttpTransport,
} from '../s3-compatible/index.js';
import {
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
  assertManagedMediaAssetPrefix,
  assertManagedMediaObjectKey,
  hashManagedMediaBody,
  readManagedMediaObjectContentHash,
  type ManagedMediaDeliveryProvider,
  type ManagedMediaObjectMetadata,
  type PutImmutableMediaObjectInput,
} from './contracts.js';

const CONTENT_HASH_HEADER = 'x-amz-meta-smart-fitness-sha256' as const;
const MAX_IMMUTABLE_OBJECT_BYTES = 16 * 1024 * 1024;
const MAX_PREFIX_OBJECTS = 64;
const MAX_LIST_PAGES = 8;
const MAX_CLEANUP_SWEEPS = 4;
const SHA256_PATTERN = /^[0-9a-f]{64}$/u;

export type S3CompatibleMediaDeliveryOptions = S3CompatibleClientConfig & {
  publicBaseUrl: string;
  transport?: S3CompatibleHttpTransport;
  now?: () => Date;
};

const isSuccess = (status: number): boolean => status >= 200 && status < 300;

const parsePositiveIntegerHeader = (
  value: string | undefined,
  label: string,
): number => {
  if (!value || !/^\d+$/u.test(value)) {
    throw new Error(`${label} is invalid`);
  }
  const parsed = Number(value);
  if (
    !Number.isSafeInteger(parsed) ||
    parsed < 1 ||
    parsed > MAX_IMMUTABLE_OBJECT_BYTES
  ) {
    throw new Error(`${label} is invalid`);
  }
  return parsed;
};

const parseCreatedAt = (value: string | undefined): Date => {
  if (!value)
    throw new Error('Immutable media last-modified metadata is missing');
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Immutable media last-modified metadata is invalid');
  }
  return parsed;
};

const validatePublicBaseUrl = (value: string): string => {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '' && url.pathname !== '/')
  ) {
    throw new Error('Immutable media public base URL is invalid');
  }
  return url.origin;
};

const sameMetadata = (
  metadata: ManagedMediaObjectMetadata,
  input: PutImmutableMediaObjectInput,
): boolean =>
  metadata.objectKey === input.objectKey &&
  metadata.contentType === input.contentType &&
  metadata.contentLength === input.body.length &&
  metadata.contentHash === input.contentHash &&
  metadata.cacheControl === input.cacheControl;

export class S3CompatibleMediaDeliveryProvider implements ManagedMediaDeliveryProvider {
  private readonly config: S3CompatibleClientConfig;
  private readonly publicBaseUrl: string;
  private readonly transport: S3CompatibleHttpTransport;
  private readonly now: () => Date;

  constructor(options: S3CompatibleMediaDeliveryOptions) {
    this.config = {
      endpointUrl: options.endpointUrl,
      region: options.region,
      bucket: options.bucket,
      credentials: options.credentials,
      timeoutMs: options.timeoutMs,
    };
    validateS3CompatibleClientConfig(this.config);
    this.publicBaseUrl = validatePublicBaseUrl(options.publicBaseUrl);
    this.transport = options.transport ?? new NodeS3CompatibleHttpTransport();
    this.now = options.now ?? (() => new Date());
  }

  async putImmutableObject(
    input: PutImmutableMediaObjectInput,
  ): Promise<ManagedMediaObjectMetadata> {
    assertManagedMediaObjectKey(input.objectKey);
    if (
      input.contentType !== 'image/jpeg' ||
      input.cacheControl !== MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL ||
      input.body.length < 1 ||
      input.body.length > MAX_IMMUTABLE_OBJECT_BYTES ||
      !SHA256_PATTERN.test(input.contentHash) ||
      hashManagedMediaBody(input.body) !== input.contentHash ||
      readManagedMediaObjectContentHash(input.objectKey) !== input.contentHash
    ) {
      throw new Error('Immutable media object metadata is invalid');
    }

    const existing = await this.headImmutableObject(input.objectKey);
    if (existing) {
      if (sameMetadata(existing, input)) return existing;
      throw new Error('Immutable media object key already contains other data');
    }

    const request = createS3AuthorizedRequest({
      config: this.config,
      method: 'PUT',
      objectKey: input.objectKey,
      headers: {
        'cache-control': input.cacheControl,
        'content-length': String(input.body.length),
        'content-type': input.contentType,
        'if-none-match': '*',
        [CONTENT_HASH_HEADER]: input.contentHash,
      },
      payloadHash: input.contentHash,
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
      const raced = await this.headImmutableObject(input.objectKey);
      if (raced && sameMetadata(raced, input)) return raced;
      throw new Error('Immutable media object key already contains other data');
    }
    if (!isSuccess(response.status)) {
      throw new Error('S3-compatible immutable media write failed');
    }
    return {
      objectKey: input.objectKey,
      contentType: 'image/jpeg',
      contentLength: input.body.length,
      contentHash: input.contentHash,
      cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
      createdAt: input.createdAt ?? this.now(),
    };
  }

  async headImmutableObject(
    objectKey: string,
  ): Promise<ManagedMediaObjectMetadata | null> {
    assertManagedMediaObjectKey(objectKey);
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
      throw new Error('S3-compatible immutable media metadata read failed');
    }

    const contentHash = response.headers[CONTENT_HASH_HEADER];
    if (
      response.headers['content-type'] !== 'image/jpeg' ||
      response.headers['cache-control'] !==
        MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL ||
      !contentHash ||
      !SHA256_PATTERN.test(contentHash) ||
      readManagedMediaObjectContentHash(objectKey) !== contentHash
    ) {
      throw new Error('Immutable media object metadata is invalid');
    }
    return {
      objectKey,
      contentType: 'image/jpeg',
      contentLength: parsePositiveIntegerHeader(
        response.headers['content-length'],
        'Immutable media content length',
      ),
      contentHash,
      cacheControl: MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
      createdAt: parseCreatedAt(response.headers['last-modified']),
    };
  }

  async deleteImmutableObject(objectKey: string): Promise<void> {
    assertManagedMediaObjectKey(objectKey);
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
      throw new Error('S3-compatible immutable media deletion failed');
    }
  }

  async deleteImmutableObjectsByPrefix(prefix: string): Promise<number> {
    assertManagedMediaAssetPrefix(prefix);
    const deleted = new Set<string>();
    for (let sweep = 0; sweep < MAX_CLEANUP_SWEEPS; sweep += 1) {
      const keys = await this.listImmutableObjects(prefix);
      if (keys.length === 0) return deleted.size;
      for (const objectKey of keys) {
        await this.deleteImmutableObject(objectKey);
        deleted.add(objectKey);
      }
    }
    if ((await this.listImmutableObjects(prefix)).length > 0) {
      throw new Error('S3-compatible immutable media prefix cleanup failed');
    }
    return deleted.size;
  }

  buildPublicUrl(objectKey: string): string {
    assertManagedMediaObjectKey(objectKey);
    return `${this.publicBaseUrl}/${objectKey}`;
  }

  private async listImmutableObjects(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    const seenTokens = new Set<string>();
    let continuationToken: string | undefined;
    for (let pageNumber = 0; pageNumber < MAX_LIST_PAGES; pageNumber += 1) {
      const request = createS3AuthorizedRequest({
        config: this.config,
        method: 'GET',
        query: buildS3ListObjectsV2Query(prefix, continuationToken),
        now: this.now(),
      });
      const response = await this.transport.request({
        method: 'GET',
        url: request.url,
        headers: request.headers,
        timeoutMs: this.config.timeoutMs,
        maxResponseBytes: S3_COMPATIBLE_MAX_LIST_BODY_BYTES,
      });
      if (!isSuccess(response.status)) {
        throw new Error('S3-compatible immutable media listing failed');
      }
      const page = parseS3ListObjectsV2Response({
        body: response.body,
        bucket: this.config.bucket,
        prefix,
        maxKeys: S3_LIST_OBJECTS_MAX_KEYS,
      });
      for (const objectKey of page.keys) {
        assertManagedMediaObjectKey(objectKey);
        if (!objectKey.startsWith(prefix) || keys.includes(objectKey)) {
          throw new Error('S3-compatible immutable media listing failed');
        }
        keys.push(objectKey);
        if (keys.length > MAX_PREFIX_OBJECTS) {
          throw new Error(
            'S3-compatible immutable media listing exceeded bounds',
          );
        }
      }
      if (!page.nextContinuationToken) return keys;
      if (seenTokens.has(page.nextContinuationToken)) {
        throw new Error('S3-compatible immutable media pagination failed');
      }
      seenTokens.add(page.nextContinuationToken);
      continuationToken = page.nextContinuationToken;
    }
    throw new Error('S3-compatible immutable media pagination exceeded bounds');
  }
}
