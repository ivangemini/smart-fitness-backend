import { createHash } from 'node:crypto';

export const MANAGED_MEDIA_DELIVERY_VERSION = 1 as const;
export const MANAGED_MEDIA_PUBLIC_KEY_PREFIX =
  'public/social-media/v1/' as const;
export const MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL =
  'public, max-age=31536000, immutable' as const;

export type PutImmutableMediaObjectInput = {
  objectKey: string;
  contentType: 'image/jpeg';
  body: Buffer;
  contentHash: string;
  cacheControl: typeof MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL;
  createdAt?: Date;
};

export type ManagedMediaObjectMetadata = {
  objectKey: string;
  contentType: 'image/jpeg';
  contentLength: number;
  contentHash: string;
  cacheControl: typeof MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL;
  createdAt: Date;
};

export interface ManagedMediaDeliveryProvider {
  putImmutableObject(
    input: PutImmutableMediaObjectInput,
  ): Promise<ManagedMediaObjectMetadata>;
  headImmutableObject(
    objectKey: string,
  ): Promise<ManagedMediaObjectMetadata | null>;
  deleteImmutableObject(objectKey: string): Promise<void>;
  deleteImmutableObjectsByPrefix(prefix: string): Promise<number>;
  buildPublicUrl(objectKey: string): string;
}

const UUID_SOURCE =
  '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const HASH_SOURCE = '[0-9a-f]{64}';
const UUID_PATTERN = new RegExp(`^${UUID_SOURCE}$`, 'u');
const SHA256_PATTERN = new RegExp(`^${HASH_SOURCE}$`, 'u');
const ASSET_PREFIX_PATTERN = new RegExp(
  `^${MANAGED_MEDIA_PUBLIC_KEY_PREFIX}${UUID_SOURCE}/$`,
  'u',
);
const OBJECT_KEY_PATTERN = new RegExp(
  `^${MANAGED_MEDIA_PUBLIC_KEY_PREFIX}${UUID_SOURCE}/[a-z0-9_]{3,32}/(${HASH_SOURCE})\\.jpg$`,
  'u',
);

const assertUuid = (value: string, label: string): void => {
  if (!UUID_PATTERN.test(value)) {
    throw new Error(`${label} must be a canonical lowercase UUID`);
  }
};

export const buildManagedMediaAssetPrefix = (assetId: string): string => {
  assertUuid(assetId, 'Asset ID');
  return `${MANAGED_MEDIA_PUBLIC_KEY_PREFIX}${assetId}/`;
};

export const buildManagedMediaVariantObjectKey = (input: {
  assetId: string;
  variantName: string;
  contentHash: string;
}): string => {
  if (!/^[a-z0-9_]{3,32}$/u.test(input.variantName)) {
    throw new Error('Managed media variant name is invalid');
  }
  if (!SHA256_PATTERN.test(input.contentHash)) {
    throw new Error('Managed media content hash is invalid');
  }
  return `${buildManagedMediaAssetPrefix(input.assetId)}${input.variantName}/${input.contentHash}.jpg`;
};

export const assertManagedMediaAssetPrefix = (prefix: string): void => {
  if (!ASSET_PREFIX_PATTERN.test(prefix)) {
    throw new Error('Managed media prefix is outside the immutable namespace');
  }
};

export const assertManagedMediaObjectKey = (objectKey: string): void => {
  if (!OBJECT_KEY_PATTERN.test(objectKey)) {
    throw new Error('Managed media object key is invalid');
  }
};

export const readManagedMediaObjectContentHash = (
  objectKey: string,
): string => {
  const match = OBJECT_KEY_PATTERN.exec(objectKey);
  const contentHash = match?.[1];
  if (!contentHash) {
    throw new Error('Managed media object key is invalid');
  }
  return contentHash;
};

export const hashManagedMediaBody = (body: Buffer): string =>
  createHash('sha256').update(body).digest('hex');
