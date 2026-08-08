import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

import { PRIVATE_DATA_ACCESS_EXPORT_KEY_PREFIX } from '../modules/object-storage/index.js';
import type { DataAccessExportJsonArtifact } from './data-access-export-artifact.js';

export const DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_ARTIFACT_RETENTION_MS = 24 * 60 * 60 * 1000;
export const DATA_ACCESS_EXPORT_MAX_ARTIFACT_RETENTION_MS =
  DATA_ACCESS_EXPORT_ARTIFACT_RETENTION_MS;
export const DATA_ACCESS_EXPORT_DOWNLOAD_GRANT_TTL_MS = 5 * 60 * 1000;
export const DATA_ACCESS_EXPORT_MAX_DOWNLOAD_GRANT_TTL_MS = 15 * 60 * 1000;
export const DATA_ACCESS_EXPORT_MIN_DOWNLOAD_GRANT_TTL_MS = 30 * 1000;

const ARTIFACT_REFERENCE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

export type DataAccessExportArtifactLifecycleState =
  'pending_storage' | 'available' | 'revoked' | 'failed' | 'deleted';

export type DataAccessExportArtifactFailureCode =
  | 'storage_unavailable'
  | 'storage_integrity_mismatch'
  | 'generation_drift'
  | 'cleanup_failed';

export type DataAccessExportArtifactLifecycle = {
  deliverySchemaVersion: typeof DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION;
  artifactReference: string;
  userId: string;
  requestReference: string;
  objectKey: string;
  filename: DataAccessExportJsonArtifact['filename'];
  mediaType: DataAccessExportJsonArtifact['mediaType'];
  byteLength: number;
  sha256: string;
  state: DataAccessExportArtifactLifecycleState;
  createdAt: string;
  expiresAt: string;
  availableAt: string | null;
  revokedAt: string | null;
  failedAt: string | null;
  deletedAt: string | null;
  failureCode: DataAccessExportArtifactFailureCode | null;
};

export type DataAccessExportDownloadGrantPersistence = {
  deliverySchemaVersion: typeof DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION;
  artifactReference: string;
  userId: string;
  tokenHash: string;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
};

export type IssuedDataAccessExportDownloadGrant = {
  token: string;
  persistence: DataAccessExportDownloadGrantPersistence;
};

export type DataAccessExportDownloadGrantDecision =
  | { status: 'authorized' }
  | {
      status: 'blocked';
      code:
        | 'artifact_unavailable'
        | 'grant_not_authorized'
        | 'grant_expired'
        | 'grant_revoked';
    };

const parseDateMs = (value: string): number | null => {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

const isValidArtifactReference = (value: string): boolean =>
  ARTIFACT_REFERENCE_PATTERN.test(value);

export const buildDataAccessExportPrivateObjectKey = (
  artifactReference: string,
): string => {
  if (!isValidArtifactReference(artifactReference)) {
    throw new Error('Data-access export artifact reference is invalid');
  }
  return `${PRIVATE_DATA_ACCESS_EXPORT_KEY_PREFIX}${artifactReference}.json`;
};

export const createDataAccessExportArtifactLifecycle = (input: {
  userId: string;
  requestReference: string;
  artifact: DataAccessExportJsonArtifact;
  now?: Date;
  retentionMs?: number;
  artifactReference?: string;
}): DataAccessExportArtifactLifecycle | null => {
  const now = input.now ?? new Date();
  const retentionMs =
    input.retentionMs ?? DATA_ACCESS_EXPORT_ARTIFACT_RETENTION_MS;
  const artifactReference = input.artifactReference ?? randomUUID();

  if (
    !input.userId.trim() ||
    !input.requestReference.trim() ||
    !isValidArtifactReference(artifactReference) ||
    !Number.isSafeInteger(retentionMs) ||
    retentionMs < DATA_ACCESS_EXPORT_MIN_DOWNLOAD_GRANT_TTL_MS ||
    retentionMs > DATA_ACCESS_EXPORT_MAX_ARTIFACT_RETENTION_MS ||
    !Number.isSafeInteger(input.artifact.byteLength) ||
    input.artifact.byteLength < 1 ||
    !SHA256_PATTERN.test(input.artifact.sha256)
  ) {
    return null;
  }

  return {
    deliverySchemaVersion: DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION,
    artifactReference,
    userId: input.userId,
    requestReference: input.requestReference,
    objectKey: buildDataAccessExportPrivateObjectKey(artifactReference),
    filename: input.artifact.filename,
    mediaType: input.artifact.mediaType,
    byteLength: input.artifact.byteLength,
    sha256: input.artifact.sha256,
    state: 'pending_storage',
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + retentionMs).toISOString(),
    availableAt: null,
    revokedAt: null,
    failedAt: null,
    deletedAt: null,
    failureCode: null,
  };
};

export const markDataAccessExportArtifactAvailable = (
  lifecycle: DataAccessExportArtifactLifecycle,
  at: Date,
): DataAccessExportArtifactLifecycle | null => {
  if (
    lifecycle.state !== 'pending_storage' ||
    at.getTime() < Date.parse(lifecycle.createdAt)
  ) {
    return null;
  }
  return {
    ...lifecycle,
    state: 'available',
    availableAt: at.toISOString(),
  };
};

export const revokeDataAccessExportArtifact = (
  lifecycle: DataAccessExportArtifactLifecycle,
  at: Date,
): DataAccessExportArtifactLifecycle | null => {
  if (
    lifecycle.state !== 'pending_storage' &&
    lifecycle.state !== 'available'
  ) {
    return null;
  }
  return {
    ...lifecycle,
    state: 'revoked',
    revokedAt: at.toISOString(),
  };
};

export const failDataAccessExportArtifact = (
  lifecycle: DataAccessExportArtifactLifecycle,
  failureCode: DataAccessExportArtifactFailureCode,
  at: Date,
): DataAccessExportArtifactLifecycle | null => {
  if (lifecycle.state !== 'pending_storage') return null;
  return {
    ...lifecycle,
    state: 'failed',
    failedAt: at.toISOString(),
    failureCode,
  };
};

export const markDataAccessExportArtifactDeleted = (
  lifecycle: DataAccessExportArtifactLifecycle,
  at: Date,
): DataAccessExportArtifactLifecycle | null => {
  if (lifecycle.state === 'deleted') return null;
  return {
    ...lifecycle,
    state: 'deleted',
    deletedAt: at.toISOString(),
  };
};

export const dataAccessExportArtifactNeedsCleanup = (
  lifecycle: DataAccessExportArtifactLifecycle,
  now: Date,
): boolean => {
  if (lifecycle.state === 'deleted') return false;
  if (lifecycle.state === 'revoked' || lifecycle.state === 'failed')
    return true;
  const expiresAt = parseDateMs(lifecycle.expiresAt);
  return expiresAt === null || now.getTime() >= expiresAt;
};

export const dataAccessExportArtifactIsDownloadable = (
  lifecycle: DataAccessExportArtifactLifecycle,
  now: Date,
): boolean => {
  if (lifecycle.state !== 'available') return false;
  const expiresAt = parseDateMs(lifecycle.expiresAt);
  return expiresAt !== null && now.getTime() < expiresAt;
};

export const hashDataAccessExportDownloadGrantToken = (
  artifactReference: string,
  token: string,
): string =>
  createHash('sha256')
    .update(`${artifactReference}\n${token}`, 'utf8')
    .digest('hex');

export const issueDataAccessExportDownloadGrant = (input: {
  lifecycle: DataAccessExportArtifactLifecycle;
  authenticatedUserId: string;
  now?: Date;
  ttlMs?: number;
}): IssuedDataAccessExportDownloadGrant | null => {
  const now = input.now ?? new Date();
  const ttlMs = input.ttlMs ?? DATA_ACCESS_EXPORT_DOWNLOAD_GRANT_TTL_MS;
  const lifecycleExpiresAt = parseDateMs(input.lifecycle.expiresAt);

  if (
    input.authenticatedUserId !== input.lifecycle.userId ||
    !dataAccessExportArtifactIsDownloadable(input.lifecycle, now) ||
    lifecycleExpiresAt === null ||
    !Number.isSafeInteger(ttlMs) ||
    ttlMs < DATA_ACCESS_EXPORT_MIN_DOWNLOAD_GRANT_TTL_MS ||
    ttlMs > DATA_ACCESS_EXPORT_MAX_DOWNLOAD_GRANT_TTL_MS
  ) {
    return null;
  }

  const grantExpiresAtMs = Math.min(now.getTime() + ttlMs, lifecycleExpiresAt);
  if (
    grantExpiresAtMs - now.getTime() <
    DATA_ACCESS_EXPORT_MIN_DOWNLOAD_GRANT_TTL_MS
  ) {
    return null;
  }

  const token = randomBytes(32).toString('base64url');
  return {
    token,
    persistence: {
      deliverySchemaVersion: DATA_ACCESS_EXPORT_DELIVERY_SCHEMA_VERSION,
      artifactReference: input.lifecycle.artifactReference,
      userId: input.authenticatedUserId,
      tokenHash: hashDataAccessExportDownloadGrantToken(
        input.lifecycle.artifactReference,
        token,
      ),
      issuedAt: now.toISOString(),
      expiresAt: new Date(grantExpiresAtMs).toISOString(),
      revokedAt: null,
    },
  };
};

export const revokeDataAccessExportDownloadGrant = (
  grant: DataAccessExportDownloadGrantPersistence,
  at: Date,
): DataAccessExportDownloadGrantPersistence => ({
  ...grant,
  revokedAt: grant.revokedAt ?? at.toISOString(),
});

const tokenHashMatches = (
  artifactReference: string,
  token: string,
  expectedHash: string,
): boolean => {
  if (!SHA256_PATTERN.test(expectedHash)) return false;
  const actual = Buffer.from(
    hashDataAccessExportDownloadGrantToken(artifactReference, token),
    'hex',
  );
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

export const authorizeDataAccessExportDownloadGrant = (input: {
  lifecycle: DataAccessExportArtifactLifecycle;
  grant: DataAccessExportDownloadGrantPersistence;
  authenticatedUserId: string;
  token: string;
  now?: Date;
}): DataAccessExportDownloadGrantDecision => {
  const now = input.now ?? new Date();
  if (!dataAccessExportArtifactIsDownloadable(input.lifecycle, now)) {
    return { status: 'blocked', code: 'artifact_unavailable' };
  }
  if (input.grant.revokedAt) {
    return { status: 'blocked', code: 'grant_revoked' };
  }
  const grantExpiresAt = parseDateMs(input.grant.expiresAt);
  if (grantExpiresAt === null || now.getTime() >= grantExpiresAt) {
    return { status: 'blocked', code: 'grant_expired' };
  }
  if (
    input.authenticatedUserId !== input.lifecycle.userId ||
    input.grant.userId !== input.lifecycle.userId ||
    input.grant.artifactReference !== input.lifecycle.artifactReference ||
    !tokenHashMatches(
      input.lifecycle.artifactReference,
      input.token,
      input.grant.tokenHash,
    )
  ) {
    return { status: 'blocked', code: 'grant_not_authorized' };
  }
  return { status: 'authorized' };
};
