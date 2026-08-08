import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
  DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
  DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
  type DataAccessExportJsonArtifact,
} from '../src/privacy/data-access-export-artifact.js';
import {
  DATA_ACCESS_EXPORT_ARTIFACT_RETENTION_MS,
  DATA_ACCESS_EXPORT_DOWNLOAD_GRANT_TTL_MS,
  DATA_ACCESS_EXPORT_MAX_ARTIFACT_RETENTION_MS,
  DATA_ACCESS_EXPORT_MAX_DOWNLOAD_GRANT_TTL_MS,
  authorizeDataAccessExportDownloadGrant,
  buildDataAccessExportPrivateObjectKey,
  createDataAccessExportArtifactLifecycle,
  dataAccessExportArtifactIsDownloadable,
  dataAccessExportArtifactNeedsCleanup,
  failDataAccessExportArtifact,
  issueDataAccessExportDownloadGrant,
  markDataAccessExportArtifactAvailable,
  markDataAccessExportArtifactDeleted,
  revokeDataAccessExportArtifact,
  revokeDataAccessExportDownloadGrant,
} from '../src/privacy/data-access-export-delivery-contract.js';

const USER_ID = '2f0b02d7-531d-4d18-b8ca-b536b7fd99f4';
const OTHER_USER_ID = 'af3413ab-dfd9-427c-a925-fec081b54dd4';
const REQUEST_REFERENCE = 'request-ref-not-in-object-key';
const ARTIFACT_REFERENCE = '239f10b1-1cf7-4b0c-8723-abdfa4db3e08';
const OTHER_ARTIFACT_REFERENCE = '47d1b317-cdf1-44ab-938f-16b9763359b7';
const CREATED_AT = new Date('2026-08-08T11:00:00.000Z');

const createArtifact = (): DataAccessExportJsonArtifact => {
  const bytes = Buffer.from('{"schemaVersion":1,"ok":true}', 'utf8');
  return {
    artifactSchemaVersion: DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
    mediaType: DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
    filename: DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
    byteLength: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes,
  };
};

const createPendingLifecycle = () => {
  const lifecycle = createDataAccessExportArtifactLifecycle({
    userId: USER_ID,
    requestReference: REQUEST_REFERENCE,
    artifact: createArtifact(),
    now: CREATED_AT,
    artifactReference: ARTIFACT_REFERENCE,
  });
  if (!lifecycle) throw new Error('Test lifecycle was invalid');
  return lifecycle;
};

const createAvailableLifecycle = () => {
  const available = markDataAccessExportArtifactAvailable(
    createPendingLifecycle(),
    new Date(CREATED_AT.getTime() + 1_000),
  );
  if (!available) throw new Error('Test lifecycle could not become available');
  return available;
};

describe('data-access export secure delivery contract', () => {
  it('builds a private non-identifying export object key', () => {
    const key = buildDataAccessExportPrivateObjectKey(ARTIFACT_REFERENCE);

    expect(key).toBe(
      `private/data-access-export/v1/${ARTIFACT_REFERENCE}.json`,
    );
    expect(key).not.toContain(USER_ID);
    expect(key).not.toContain(REQUEST_REFERENCE);
    expect(() => buildDataAccessExportPrivateObjectKey('../escape')).toThrow();
  });

  it('creates a bounded pending lifecycle with explicit expiry', () => {
    const lifecycle = createPendingLifecycle();

    expect(lifecycle).toMatchObject({
      deliverySchemaVersion: 1,
      artifactReference: ARTIFACT_REFERENCE,
      userId: USER_ID,
      requestReference: REQUEST_REFERENCE,
      state: 'pending_storage',
      createdAt: CREATED_AT.toISOString(),
      expiresAt: new Date(
        CREATED_AT.getTime() + DATA_ACCESS_EXPORT_ARTIFACT_RETENTION_MS,
      ).toISOString(),
      availableAt: null,
      revokedAt: null,
      failedAt: null,
      deletedAt: null,
      failureCode: null,
    });

    expect(
      createDataAccessExportArtifactLifecycle({
        userId: USER_ID,
        requestReference: REQUEST_REFERENCE,
        artifact: createArtifact(),
        now: CREATED_AT,
        retentionMs: DATA_ACCESS_EXPORT_MAX_ARTIFACT_RETENTION_MS + 1,
        artifactReference: ARTIFACT_REFERENCE,
      }),
    ).toBeNull();
  });

  it('keeps lifecycle transitions explicit and terminal deletion bounded', () => {
    const pending = createPendingLifecycle();
    const available = markDataAccessExportArtifactAvailable(
      pending,
      new Date(CREATED_AT.getTime() + 1_000),
    );
    expect(available?.state).toBe('available');
    expect(
      markDataAccessExportArtifactAvailable(available!, CREATED_AT),
    ).toBeNull();

    const revoked = revokeDataAccessExportArtifact(
      available!,
      new Date(CREATED_AT.getTime() + 2_000),
    );
    expect(revoked?.state).toBe('revoked');
    expect(dataAccessExportArtifactNeedsCleanup(revoked!, CREATED_AT)).toBe(
      true,
    );

    const deleted = markDataAccessExportArtifactDeleted(
      revoked!,
      new Date(CREATED_AT.getTime() + 3_000),
    );
    expect(deleted?.state).toBe('deleted');
    expect(
      markDataAccessExportArtifactDeleted(deleted!, CREATED_AT),
    ).toBeNull();
    expect(dataAccessExportArtifactNeedsCleanup(deleted!, CREATED_AT)).toBe(
      false,
    );
  });

  it('marks storage failure for cleanup without making the artifact downloadable', () => {
    const failed = failDataAccessExportArtifact(
      createPendingLifecycle(),
      'storage_integrity_mismatch',
      new Date(CREATED_AT.getTime() + 1_000),
    );

    expect(failed).toMatchObject({
      state: 'failed',
      failureCode: 'storage_integrity_mismatch',
    });
    expect(dataAccessExportArtifactIsDownloadable(failed!, CREATED_AT)).toBe(
      false,
    );
    expect(dataAccessExportArtifactNeedsCleanup(failed!, CREATED_AT)).toBe(
      true,
    );
  });

  it('treats an available artifact as unavailable at its exact expiry', () => {
    const available = createAvailableLifecycle();
    const beforeExpiry = new Date(Date.parse(available.expiresAt) - 1);
    const atExpiry = new Date(available.expiresAt);

    expect(
      dataAccessExportArtifactIsDownloadable(available, beforeExpiry),
    ).toBe(true);
    expect(dataAccessExportArtifactIsDownloadable(available, atExpiry)).toBe(
      false,
    );
    expect(dataAccessExportArtifactNeedsCleanup(available, atExpiry)).toBe(
      true,
    );
  });

  it('issues an owner-session-bound short-lived grant while persisting only its hash', () => {
    const lifecycle = createAvailableLifecycle();
    const now = new Date(CREATED_AT.getTime() + 5_000);
    const issued = issueDataAccessExportDownloadGrant({
      lifecycle,
      authenticatedUserId: USER_ID,
      now,
    });

    expect(issued).not.toBeNull();
    expect(issued!.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(issued!.persistence).toMatchObject({
      deliverySchemaVersion: 1,
      artifactReference: ARTIFACT_REFERENCE,
      userId: USER_ID,
      issuedAt: now.toISOString(),
      expiresAt: new Date(
        now.getTime() + DATA_ACCESS_EXPORT_DOWNLOAD_GRANT_TTL_MS,
      ).toISOString(),
      revokedAt: null,
    });
    expect(issued!.persistence.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(issued!.persistence)).not.toContain(issued!.token);

    expect(
      authorizeDataAccessExportDownloadGrant({
        lifecycle,
        grant: issued!.persistence,
        authenticatedUserId: USER_ID,
        token: issued!.token,
        now: new Date(now.getTime() + 1_000),
      }),
    ).toEqual({ status: 'authorized' });
  });

  it('does not let the opaque token act as an owner-independent bearer credential', () => {
    const lifecycle = createAvailableLifecycle();
    const now = new Date(CREATED_AT.getTime() + 5_000);
    const issued = issueDataAccessExportDownloadGrant({
      lifecycle,
      authenticatedUserId: USER_ID,
      now,
    })!;

    expect(
      authorizeDataAccessExportDownloadGrant({
        lifecycle,
        grant: issued.persistence,
        authenticatedUserId: OTHER_USER_ID,
        token: issued.token,
        now,
      }),
    ).toEqual({ status: 'blocked', code: 'grant_not_authorized' });

    expect(
      authorizeDataAccessExportDownloadGrant({
        lifecycle,
        grant: {
          ...issued.persistence,
          artifactReference: OTHER_ARTIFACT_REFERENCE,
        },
        authenticatedUserId: USER_ID,
        token: issued.token,
        now,
      }),
    ).toEqual({ status: 'blocked', code: 'grant_not_authorized' });

    expect(
      authorizeDataAccessExportDownloadGrant({
        lifecycle,
        grant: issued.persistence,
        authenticatedUserId: USER_ID,
        token: `${issued.token.slice(0, -1)}x`,
        now,
      }),
    ).toEqual({ status: 'blocked', code: 'grant_not_authorized' });
  });

  it('fails closed for expired or revoked grants and unavailable artifacts', () => {
    const lifecycle = createAvailableLifecycle();
    const now = new Date(CREATED_AT.getTime() + 5_000);
    const issued = issueDataAccessExportDownloadGrant({
      lifecycle,
      authenticatedUserId: USER_ID,
      now,
      ttlMs: DATA_ACCESS_EXPORT_DOWNLOAD_GRANT_TTL_MS,
    })!;

    expect(
      authorizeDataAccessExportDownloadGrant({
        lifecycle,
        grant: issued.persistence,
        authenticatedUserId: USER_ID,
        token: issued.token,
        now: new Date(issued.persistence.expiresAt),
      }),
    ).toEqual({ status: 'blocked', code: 'grant_expired' });

    const revoked = revokeDataAccessExportDownloadGrant(
      issued.persistence,
      new Date(now.getTime() + 1_000),
    );
    expect(
      authorizeDataAccessExportDownloadGrant({
        lifecycle,
        grant: revoked,
        authenticatedUserId: USER_ID,
        token: issued.token,
        now: new Date(now.getTime() + 2_000),
      }),
    ).toEqual({ status: 'blocked', code: 'grant_revoked' });

    const artifactRevoked = revokeDataAccessExportArtifact(
      lifecycle,
      new Date(now.getTime() + 1_000),
    )!;
    expect(
      authorizeDataAccessExportDownloadGrant({
        lifecycle: artifactRevoked,
        grant: issued.persistence,
        authenticatedUserId: USER_ID,
        token: issued.token,
        now: new Date(now.getTime() + 2_000),
      }),
    ).toEqual({ status: 'blocked', code: 'artifact_unavailable' });
  });

  it('bounds grant TTL and refuses grants when the artifact cannot remain valid for the minimum window', () => {
    const lifecycle = createAvailableLifecycle();
    const now = new Date(CREATED_AT.getTime() + 5_000);

    expect(
      issueDataAccessExportDownloadGrant({
        lifecycle,
        authenticatedUserId: USER_ID,
        now,
        ttlMs: DATA_ACCESS_EXPORT_MAX_DOWNLOAD_GRANT_TTL_MS + 1,
      }),
    ).toBeNull();

    expect(
      issueDataAccessExportDownloadGrant({
        lifecycle,
        authenticatedUserId: OTHER_USER_ID,
        now,
      }),
    ).toBeNull();

    expect(
      issueDataAccessExportDownloadGrant({
        lifecycle,
        authenticatedUserId: USER_ID,
        now: new Date(Date.parse(lifecycle.expiresAt) - 10_000),
      }),
    ).toBeNull();
  });
});
