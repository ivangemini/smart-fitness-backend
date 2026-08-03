import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
  MANAGED_MEDIA_PUBLIC_KEY_PREFIX,
} from '../modules/media-delivery/contracts.js';
import {
  PRIVATE_MODERATION_MASTER_KEY_PREFIX,
  PRIVATE_QUARANTINE_KEY_PREFIX,
} from '../modules/object-storage/contracts.js';

const PRIVATE_POLICY_PATH =
  'deploy/policies/private-media-storage.policy.example.json';
const DELIVERY_POLICY_PATH =
  'deploy/policies/immutable-media-delivery.policy.example.json';
const CDN_POLICY_PATH = 'deploy/policies/media-cdn-origin.policy.example.json';
const DOCUMENT_PATH = 'docs/operations/storage-delivery-policies.md';
const POLICY_PATHS = [
  PRIVATE_POLICY_PATH,
  DELIVERY_POLICY_PATH,
  CDN_POLICY_PATH,
] as const;

type JsonObject = Record<string, unknown>;

const readRepositoryFile = (path: string): string =>
  readFileSync(join(process.cwd(), path), 'utf8');

const requireObject = (value: unknown, label: string): JsonObject => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as JsonObject;
};

const requireStringArray = (value: unknown, label: string): string[] => {
  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== 'string')
  ) {
    throw new Error(`${label} must be a string array`);
  }
  return value as string[];
};

const readPolicy = (path: string): JsonObject =>
  requireObject(JSON.parse(readRepositoryFile(path)), path);

const child = (parent: JsonObject, key: string): JsonObject =>
  requireObject(parent[key], key);

const collectStrings = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === 'object') {
    return Object.values(value as JsonObject).flatMap(collectStrings);
  }
  return [];
};

describe('provider storage and delivery policy templates', () => {
  it.each(POLICY_PATHS)(
    '%s is explicit, placeholder-only, and not applied',
    (path) => {
      const policy = readPolicy(path);
      expect(policy.templateStatus).toBe('source_prepared_not_applied');
      expect(policy.targetEnvironment).toBe(
        '__REQUIRED_STAGING_OR_PRODUCTION__',
      );

      const serialized = JSON.stringify(policy);
      expect(serialized).not.toMatch(/\bAKIA[A-Z0-9]{12,}\b/u);
      expect(serialized).not.toMatch(/\bre_[A-Za-z0-9_-]{8,}\b/u);
      expect(serialized).not.toMatch(/\b\d{12}\b/u);
      expect(serialized).not.toContain('arn:');
      expect(serialized).not.toContain('https://');
    },
  );

  it('keeps private media inaccessible and aligned with storage namespaces', () => {
    const policy = readPolicy(PRIVATE_POLICY_PATH);
    const resource = child(policy, 'resource');
    const access = child(policy, 'access');
    const browserUpload = child(access, 'browserUpload');
    const encryption = child(policy, 'encryption');
    const objectControls = child(policy, 'objectControls');
    const lifecycle = child(policy, 'lifecycle');

    expect(
      requireStringArray(resource.keyPrefixes, 'private key prefixes'),
    ).toEqual([
      PRIVATE_QUARANTINE_KEY_PREFIX,
      PRIVATE_MODERATION_MASTER_KEY_PREFIX,
    ]);
    expect(resource.separateFromPublicDelivery).toBe(true);
    expect(access.publicAccess).toBe('blocked');
    expect(access.anonymousRead).toBe(false);
    expect(access.anonymousWrite).toBe(false);
    expect(
      requireStringArray(access.backendActions, 'private backend actions'),
    ).toEqual(['put', 'head', 'get', 'delete']);
    expect(browserUpload.enabledByPresignedPutOnly).toBe(true);
    expect(
      requireStringArray(browserUpload.allowedMethods, 'private CORS methods'),
    ).toEqual(['PUT']);
    expect(
      requireStringArray(browserUpload.allowedOrigins, 'private CORS origins'),
    ).not.toContain('*');
    expect(
      requireStringArray(browserUpload.allowedHeaders, 'private CORS headers'),
    ).toEqual(['content-type', 'x-amz-meta-smart-fitness-upload-scope']);
    expect(browserUpload.wildcardOriginsForbidden).toBe(true);
    expect(browserUpload.credentialsAllowed).toBe(false);
    expect(encryption.atRest).toBe('required');
    expect(encryption.transport).toBe('https_only');
    expect(objectControls.immutableBackendPutUsesIfNoneMatch).toBe(true);
    expect(objectControls.maximumObjectBytes).toBe(64 * 1024 * 1024);
    expect(lifecycle.automaticExpirationForManagedPrefixes).toBe('forbidden');
    expect(lifecycle.domainOwnedDeletionRequired).toBe(true);
    expect(lifecycle.retentionDeadlineOwnedByDatabase).toBe(true);
    expect(lifecycle.legalHoldMustBlockDeletion).toBe(true);
  });

  it('keeps immutable delivery private at origin and content addressed', () => {
    const policy = readPolicy(DELIVERY_POLICY_PATH);
    const resource = child(policy, 'resource');
    const access = child(policy, 'access');
    const cors = child(access, 'browserReadCors');
    const controls = child(policy, 'immutableObjectControls');
    const lifecycle = child(policy, 'lifecycle');

    expect(
      requireStringArray(resource.keyPrefixes, 'delivery key prefixes'),
    ).toEqual([MANAGED_MEDIA_PUBLIC_KEY_PREFIX]);
    expect(resource.separateFromPrivateStorage).toBe(true);
    expect(access.publicAccess).toBe('blocked_at_origin');
    expect(access.anonymousRead).toBe(false);
    expect(access.anonymousWrite).toBe(false);
    expect(access.anonymousList).toBe(false);
    expect(access.directOriginPublicRead).toBe(false);
    expect(
      requireStringArray(access.backendActions, 'delivery backend actions'),
    ).toEqual(['put', 'head', 'list_by_prefix', 'delete']);
    expect(
      requireStringArray(access.cdnOriginActions, 'CDN origin actions'),
    ).toEqual(['get', 'head']);
    expect(
      requireStringArray(cors.allowedMethods, 'delivery CORS methods'),
    ).toEqual(['GET', 'HEAD']);
    expect(
      requireStringArray(cors.allowedOrigins, 'delivery CORS origins'),
    ).not.toContain('*');
    expect(cors.wildcardOriginsForbidden).toBe(true);
    expect(controls.contentType).toBe('image/jpeg');
    expect(controls.cacheControl).toBe(MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL);
    expect(controls.contentHashAlgorithm).toBe('sha256');
    expect(controls.contentHashEmbeddedInObjectKey).toBe(true);
    expect(controls.backendPutRequiresIfNoneMatch).toBe(true);
    expect(controls.overwrite).toBe('forbidden');
    expect(controls.maximumObjectBytes).toBe(16 * 1024 * 1024);
    expect(lifecycle.automaticExpirationForManagedPrefixes).toBe('forbidden');
    expect(lifecycle.domainOwnedDeletionRequired).toBe(true);
    expect(lifecycle.legalHoldMustBlockDeletion).toBe(true);
  });

  it('limits the CDN to immutable GET and HEAD delivery', () => {
    const policy = readPolicy(CDN_POLICY_PATH);
    const distribution = child(policy, 'distribution');
    const origin = child(policy, 'origin');
    const request = child(policy, 'requestPolicy');
    const response = child(policy, 'responsePolicy');
    const cacheAndDeletion = child(policy, 'cacheAndDeletion');

    expect(distribution.managedPathPrefix).toBe(
      MANAGED_MEDIA_PUBLIC_KEY_PREFIX,
    );
    expect(distribution.httpsOnly).toBe(true);
    expect(origin.accessMode).toBe('private_origin_identity_only');
    expect(origin.directPublicOriginAccess).toBe(false);
    expect(
      requireStringArray(origin.allowedOriginMethods, 'origin methods'),
    ).toEqual(['GET', 'HEAD']);
    expect(
      requireStringArray(request.allowedViewerMethods, 'viewer methods'),
    ).toEqual(['GET', 'HEAD']);
    expect(request.queryStrings).toBe('not_forwarded');
    expect(request.cookies).toBe('not_forwarded');
    expect(request.authorizationHeader).toBe('not_forwarded');
    expect(request.requestBody).toBe('not_allowed');
    expect(request.directoryListing).toBe('not_allowed');
    expect(response.originCacheControlRequired).toBe(
      MANAGED_MEDIA_IMMUTABLE_CACHE_CONTROL,
    );
    expect(response.minimumTtlSeconds).toBe(31_536_000);
    expect(response.defaultTtlSeconds).toBe(31_536_000);
    expect(response.maximumTtlSeconds).toBe(31_536_000);
    expect(cacheAndDeletion.objectKeysAreContentAddressed).toBe(true);
    expect(cacheAndDeletion.overwrite).toBe('forbidden');
    expect(cacheAndDeletion.automaticInvalidationOnWrite).toBe(false);
    expect(cacheAndDeletion.deletionRequiresDomainOwnedDecision).toBe(true);
    expect(cacheAndDeletion.legalHoldMustBlockDeletion).toBe(true);
  });

  it('documents non-destructive translation and application gates', () => {
    const document = readRepositoryFile(DOCUMENT_PATH);

    for (const path of POLICY_PATHS) expect(document).toContain(`\`${path}\``);
    expect(document).toContain('staging');
    expect(document).toContain('production');
    expect(document).toContain(
      'Do not configure age-based automatic expiration',
    );
    expect(document).toContain('does not authorize provider selection');
    expect(document).toContain('Source completion does not imply');
    expect(document).not.toMatch(/aws\s+s3api/u);
    expect(document).not.toMatch(/terraform\s+apply/u);

    const policyStrings = POLICY_PATHS.flatMap((path) =>
      collectStrings(readPolicy(path)),
    );
    expect(policyStrings.some((value) => value.includes('__REQUIRED_'))).toBe(
      true,
    );
  });
});
