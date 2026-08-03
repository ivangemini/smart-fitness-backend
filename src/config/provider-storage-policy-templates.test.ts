import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const PRIVATE_TEMPLATE =
  'ops/policies/storage/private-quarantine-policy.template.json';
const DELIVERY_TEMPLATE =
  'ops/policies/storage/immutable-delivery-policy.template.json';
const CDN_TEMPLATE = 'ops/policies/storage/cdn-origin-policy.template.json';
const TEMPLATE_PATHS = [
  PRIVATE_TEMPLATE,
  DELIVERY_TEMPLATE,
  CDN_TEMPLATE,
] as const;

const PRIVATE_PREFIXES = [
  'private/quarantine/v1/',
  'private/moderation/v1/',
] as const;
const PUBLIC_PREFIX = 'public/social-media/v1/';
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

type JsonRecord = Record<string, unknown>;

const readRepositoryFile = (path: string): string =>
  readFileSync(join(process.cwd(), path), 'utf8');

const asRecord = (value: unknown, label: string): JsonRecord => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as JsonRecord;
};

const readTemplate = (path: string): JsonRecord =>
  asRecord(JSON.parse(readRepositoryFile(path)) as unknown, path);

const recordAt = (record: JsonRecord, key: string): JsonRecord =>
  asRecord(record[key], key);

const stringAt = (record: JsonRecord, key: string): string => {
  const value = record[key];
  if (typeof value !== 'string') throw new Error(`${key} must be a string`);
  return value;
};

const booleanAt = (record: JsonRecord, key: string): boolean => {
  const value = record[key];
  if (typeof value !== 'boolean') throw new Error(`${key} must be a boolean`);
  return value;
};

const numberAt = (record: JsonRecord, key: string): number => {
  const value = record[key];
  if (typeof value !== 'number') throw new Error(`${key} must be a number`);
  return value;
};

const stringsAt = (record: JsonRecord, key: string): string[] => {
  const value = record[key];
  if (
    !Array.isArray(value) ||
    !value.every((item) => typeof item === 'string')
  ) {
    throw new Error(`${key} must be a string array`);
  }
  return value;
};

const expectPublicAccessBlocked = (template: JsonRecord): void => {
  const publicAccess = recordAt(template, 'publicAccess');
  expect(booleanAt(publicAccess, 'blockPublicAcls')).toBe(true);
  expect(booleanAt(publicAccess, 'ignorePublicAcls')).toBe(true);
  expect(booleanAt(publicAccess, 'blockPublicPolicy')).toBe(true);
  expect(booleanAt(publicAccess, 'restrictPublicBuckets')).toBe(true);
};

const expectTransportAndEncryption = (template: JsonRecord): void => {
  expect(booleanAt(recordAt(template, 'transport'), 'tlsRequired')).toBe(true);
  expect(booleanAt(recordAt(template, 'encryption'), 'atRestRequired')).toBe(
    true,
  );
  expect(booleanAt(recordAt(template, 'ownership'), 'objectAclsDisabled')).toBe(
    true,
  );
};

const expectLifecycleIsApplicationOwned = (template: JsonRecord): void => {
  const lifecycle = recordAt(template, 'lifecycle');
  expect(booleanAt(lifecycle, 'automaticObjectExpiryEnabled')).toBe(false);
  expect(booleanAt(lifecycle, 'applicationOwnedDeletionRequired')).toBe(true);
  expect(booleanAt(lifecycle, 'legalHoldAware')).toBe(true);
  expect(booleanAt(lifecycle, 'noncurrentVersionExpiryEnabled')).toBe(false);
};

describe('provider storage and delivery policy templates', () => {
  it.each([
    [PRIVATE_TEMPLATE, 'private_quarantine_storage'],
    [DELIVERY_TEMPLATE, 'immutable_media_delivery'],
    [CDN_TEMPLATE, 'immutable_media_cdn_origin'],
  ] as const)('%s has a versioned placeholder-only contract', (path, kind) => {
    const content = readRepositoryFile(path);
    const template = readTemplate(path);

    expect(numberAt(template, 'schemaVersion')).toBe(1);
    expect(stringAt(template, 'templateKind')).toBe(kind);
    expect(stringAt(template, 'targetEnvironment')).toBe(
      '__TARGET_ENVIRONMENT__',
    );
    expect(content).toMatch(/__[A-Z0-9_]+__/u);
    expect(content).not.toMatch(/\bAKIA[A-Z0-9]{12,}\b/u);
    expect(content).not.toMatch(/\bre_[A-Za-z0-9_-]{8,}\b/u);
    expect(content).not.toMatch(/arn:(?:aws|aws-cn|aws-us-gov):/u);
    expect(content).not.toMatch(/\b\d{12}\b/u);
    expect(content).not.toMatch(/\.amazonaws\.com\b/u);
  });

  it('keeps private quarantine fully private and prefix-scoped', () => {
    const template = readTemplate(PRIVATE_TEMPLATE);
    expectPublicAccessBlocked(template);
    expectTransportAndEncryption(template);
    expectLifecycleIsApplicationOwned(template);

    expect(stringsAt(template, 'namespaces')).toEqual(PRIVATE_PREFIXES);
    const publicAccess = recordAt(template, 'publicAccess');
    expect(booleanAt(publicAccess, 'anonymousReadAllowed')).toBe(false);
    expect(booleanAt(publicAccess, 'anonymousWriteAllowed')).toBe(false);

    const backendAccess = recordAt(template, 'backendAccess');
    expect(stringsAt(backendAccess, 'allowedActions')).toEqual([
      'put_object',
      'head_object',
      'get_object',
      'delete_object',
    ]);
    expect(stringsAt(backendAccess, 'allowedPrefixes')).toEqual(
      PRIVATE_PREFIXES,
    );
    expect(booleanAt(backendAccess, 'listBucketAllowed')).toBe(false);
    expect(booleanAt(backendAccess, 'accessToOtherResourcesAllowed')).toBe(
      false,
    );
  });

  it('locks signed uploads to exact quarantine metadata and safe CORS', () => {
    const template = readTemplate(PRIVATE_TEMPLATE);
    const upload = recordAt(template, 'presignedUpload');

    expect(stringAt(upload, 'method')).toBe('PUT');
    expect(stringAt(upload, 'allowedPrefix')).toBe(PRIVATE_PREFIXES[0]);
    expect(stringsAt(upload, 'requiredSignedHeaders')).toEqual([
      'content-length',
      'content-type',
      'x-amz-meta-smart-fitness-upload-scope',
    ]);
    expect(
      stringAt(
        recordAt(upload, 'requiredMetadata'),
        'x-amz-meta-smart-fitness-upload-scope',
      ),
    ).toBe('private-quarantine-v1');
    expect(booleanAt(upload, 'arbitraryHeadersAllowed')).toBe(false);
    expect(booleanAt(upload, 'publicReadAfterUpload')).toBe(false);

    const cors = recordAt(template, 'cors');
    expect(booleanAt(cors, 'enabled')).toBe(false);
    expect(stringsAt(cors, 'allowedOrigins')).toEqual([]);
    expect(booleanAt(cors, 'wildcardOriginAllowed')).toBe(false);
    expect(booleanAt(cors, 'credentialsAllowed')).toBe(false);
  });

  it('requires immutable conditional private writes', () => {
    const writes = recordAt(
      readTemplate(PRIVATE_TEMPLATE),
      'immutableBackendWrites',
    );

    expect(booleanAt(writes, 'conditionalCreateRequired')).toBe(true);
    expect(stringAt(writes, 'conditionalHeader')).toBe('if-none-match:*');
    expect(stringAt(writes, 'contentHashMetadataHeader')).toBe(
      'x-amz-meta-smart-fitness-sha256',
    );
    expect(booleanAt(writes, 'overwriteAllowed')).toBe(false);
  });

  it('separates immutable delivery writes from CDN read access', () => {
    const template = readTemplate(DELIVERY_TEMPLATE);
    expectPublicAccessBlocked(template);
    expectTransportAndEncryption(template);
    expectLifecycleIsApplicationOwned(template);

    expect(stringAt(template, 'namespace')).toBe(PUBLIC_PREFIX);
    const publicAccess = recordAt(template, 'publicAccess');
    expect(booleanAt(publicAccess, 'anonymousOriginReadAllowed')).toBe(false);
    expect(booleanAt(publicAccess, 'anonymousWriteAllowed')).toBe(false);
    expect(booleanAt(publicAccess, 'cdnMediatedReadRequired')).toBe(true);

    const backend = recordAt(template, 'backendAccess');
    expect(stringsAt(backend, 'allowedObjectActions')).toEqual([
      'put_object',
      'head_object',
      'delete_object',
    ]);
    expect(stringsAt(backend, 'allowedBucketActions')).toEqual([
      'list_objects_v2',
    ]);
    expect(stringAt(backend, 'allowedPrefix')).toBe(PUBLIC_PREFIX);
    expect(booleanAt(backend, 'getObjectAllowed')).toBe(false);

    const cdn = recordAt(template, 'cdnOriginAccess');
    expect(stringsAt(cdn, 'allowedActions')).toEqual([
      'get_object',
      'head_object',
    ]);
    expect(stringAt(cdn, 'allowedPrefix')).toBe(PUBLIC_PREFIX);
    expect(booleanAt(cdn, 'writeAllowed')).toBe(false);
    expect(booleanAt(cdn, 'listAllowed')).toBe(false);
    expect(booleanAt(cdn, 'deleteAllowed')).toBe(false);
    expect(booleanAt(cdn, 'originBypassAllowed')).toBe(false);
  });

  it('matches the immutable JPEG and cache contract exactly', () => {
    const contract = recordAt(
      readTemplate(DELIVERY_TEMPLATE),
      'objectContract',
    );

    expect(stringAt(contract, 'contentType')).toBe('image/jpeg');
    expect(numberAt(contract, 'maximumBytes')).toBe(16 * 1024 * 1024);
    expect(stringAt(contract, 'cacheControl')).toBe(IMMUTABLE_CACHE_CONTROL);
    expect(stringAt(contract, 'contentHashMetadataHeader')).toBe(
      'x-amz-meta-smart-fitness-sha256',
    );
    expect(booleanAt(contract, 'contentHashInObjectKeyRequired')).toBe(true);
    expect(booleanAt(contract, 'conditionalCreateRequired')).toBe(true);
    expect(stringAt(contract, 'conditionalHeader')).toBe('if-none-match:*');
    expect(booleanAt(contract, 'overwriteAllowed')).toBe(false);
  });

  it('keeps the CDN read-only, immutable, and origin-authenticated', () => {
    const template = readTemplate(CDN_TEMPLATE);
    const viewer = recordAt(template, 'viewer');
    const origin = recordAt(template, 'origin');
    const forwarding = recordAt(template, 'forwarding');
    const cache = recordAt(template, 'cache');

    expect(booleanAt(viewer, 'httpsRequired')).toBe(true);
    expect(stringsAt(viewer, 'allowedMethods')).toEqual(['GET', 'HEAD']);
    expect(stringsAt(viewer, 'cachedMethods')).toEqual(['GET', 'HEAD']);
    expect(booleanAt(viewer, 'requestBodyAllowed')).toBe(false);
    expect(booleanAt(origin, 'originIdentityRequired')).toBe(true);
    expect(booleanAt(origin, 'directAnonymousAccessAllowed')).toBe(false);
    expect(stringAt(origin, 'allowedPrefix')).toBe(PUBLIC_PREFIX);
    expect(stringsAt(origin, 'allowedMethods')).toEqual(['GET', 'HEAD']);
    expect(booleanAt(origin, 'writeAllowed')).toBe(false);
    expect(booleanAt(origin, 'listAllowed')).toBe(false);
    expect(booleanAt(origin, 'deleteAllowed')).toBe(false);
    expect(booleanAt(forwarding, 'queryStrings')).toBe(false);
    expect(booleanAt(forwarding, 'cookies')).toBe(false);
    expect(booleanAt(forwarding, 'authorizationHeader')).toBe(false);
    expect(stringAt(cache, 'requiredOriginCacheControl')).toBe(
      IMMUTABLE_CACHE_CONTROL,
    );
    expect(numberAt(cache, 'defaultTtlSeconds')).toBe(31_536_000);
    expect(booleanAt(cache, 'cacheKeyIncludesQuery')).toBe(false);
    expect(booleanAt(cache, 'cacheKeyIncludesCookies')).toBe(false);
  });

  it('documents every template and the non-deployment boundary', () => {
    const document = readRepositoryFile(
      'docs/operations/storage-and-delivery-policies.md',
    );

    for (const path of TEMPLATE_PATHS)
      expect(document).toContain(`\`${path}\``);
    for (const prefix of [...PRIVATE_PREFIXES, PUBLIC_PREFIX]) {
      expect(document).toContain(prefix);
    }
    expect(document).toContain(IMMUTABLE_CACHE_CONTROL);
    expect(document).toContain('not directly deployable');
    expect(document).toContain(
      'No account, bucket, namespace, CDN distribution',
    );
    expect(document).toContain('explicitly name either');
    expect(document).toContain('staging');
    expect(document).toContain('production');
  });
});
