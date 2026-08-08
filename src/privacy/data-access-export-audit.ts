import { createHash } from 'node:crypto';

import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_SURFACE_IDS,
  type DataAccessExportPreparationRequest,
  type DataAccessExportSurfaceId,
} from './data-access-export-preparation.js';

export const DATA_ACCESS_EXPORT_AUDIT_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_IDEMPOTENCY_KEY_MAX_LENGTH = 128 as const;
export const DATA_ACCESS_EXPORT_REQUEST_REFERENCE_MAX_LENGTH = 128 as const;

export type DataAccessExportRequestIdentity = {
  auditSchemaVersion: typeof DATA_ACCESS_EXPORT_AUDIT_SCHEMA_VERSION;
  preparationSchemaVersion: typeof DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION;
  format: 'json_v1';
  canonicalSurfaceIds: readonly DataAccessExportSurfaceId[];
  requestFingerprint: string;
  idempotencyKeyHash: string | null;
};

export type DataAccessExportAuditMetadata = DataAccessExportRequestIdentity & {
  userId: string;
  requestReference: string;
  createdAt: string;
  identityReverifiedAt: string;
  reusableAuthorizationStored: false;
};

export type DataAccessExportExistingAuditIdentity = {
  userId: string;
  requestReference: string;
  requestFingerprint: string;
  idempotencyKeyHash: string;
};

export type DataAccessExportReplayDecision =
  | { status: 'new_request' }
  | { status: 'replay'; requestReference: string }
  | { status: 'conflict'; code: 'idempotency_key_reused' }
  | { status: 'blocked'; code: 'audit_identity_mismatch' };

const hash = (value: string): string =>
  createHash('sha256').update(value, 'utf8').digest('hex');

const canonicalizeSurfaceIds = (
  surfaceIds: readonly DataAccessExportSurfaceId[],
): DataAccessExportSurfaceId[] => {
  const selected = new Set(surfaceIds);
  return DATA_ACCESS_EXPORT_SURFACE_IDS.filter((surfaceId) =>
    selected.has(surfaceId),
  );
};

const normalizeRequiredText = (
  value: string,
  maxLength: number,
): string | null => {
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) return null;
  return normalized;
};

export const normalizeDataAccessExportIdempotencyKey = (
  value: string | null | undefined,
): string | null => {
  if (value === null || value === undefined) return null;
  const normalized = value.trim();
  if (
    normalized.length < 8 ||
    normalized.length > DATA_ACCESS_EXPORT_IDEMPOTENCY_KEY_MAX_LENGTH ||
    !/^[\x21-\x7e]+$/.test(normalized)
  ) {
    return null;
  }
  return normalized;
};

export const createDataAccessExportRequestIdentity = (input: {
  userId: string;
  request: DataAccessExportPreparationRequest;
  idempotencyKey?: string | null | undefined;
}): DataAccessExportRequestIdentity | null => {
  const userId = normalizeRequiredText(input.userId, 128);
  if (!userId) return null;

  const canonicalSurfaceIds = canonicalizeSurfaceIds(input.request.surfaceIds);
  if (canonicalSurfaceIds.length !== input.request.surfaceIds.length)
    return null;

  let idempotencyKeyHash: string | null = null;
  if (input.idempotencyKey !== null && input.idempotencyKey !== undefined) {
    const normalizedKey = normalizeDataAccessExportIdempotencyKey(
      input.idempotencyKey,
    );
    if (!normalizedKey) return null;
    idempotencyKeyHash = hash(`${userId}\u0000${normalizedKey}`);
  }

  const requestFingerprint = hash(
    JSON.stringify({
      schemaVersion: input.request.schemaVersion,
      format: input.request.format,
      surfaceIds: canonicalSurfaceIds,
    }),
  );

  return {
    auditSchemaVersion: DATA_ACCESS_EXPORT_AUDIT_SCHEMA_VERSION,
    preparationSchemaVersion: input.request.schemaVersion,
    format: input.request.format,
    canonicalSurfaceIds,
    requestFingerprint,
    idempotencyKeyHash,
  };
};

export const createDataAccessExportAuditMetadata = (input: {
  userId: string;
  requestReference: string;
  request: DataAccessExportPreparationRequest;
  identityReverifiedAt: Date;
  createdAt: Date;
  idempotencyKey?: string | null | undefined;
}): DataAccessExportAuditMetadata | null => {
  const userId = normalizeRequiredText(input.userId, 128);
  const requestReference = normalizeRequiredText(
    input.requestReference,
    DATA_ACCESS_EXPORT_REQUEST_REFERENCE_MAX_LENGTH,
  );
  if (!userId || !requestReference) return null;

  const identity = createDataAccessExportRequestIdentity({
    userId,
    request: input.request,
    idempotencyKey: input.idempotencyKey,
  });
  if (!identity) return null;

  const createdAt = input.createdAt.toISOString();
  const identityReverifiedAt = input.identityReverifiedAt.toISOString();
  if (identityReverifiedAt > createdAt) return null;

  return {
    ...identity,
    userId,
    requestReference,
    createdAt,
    identityReverifiedAt,
    reusableAuthorizationStored: false,
  };
};

export const resolveDataAccessExportReplay = (input: {
  current: DataAccessExportRequestIdentity;
  userId: string;
  existing: DataAccessExportExistingAuditIdentity | null;
}): DataAccessExportReplayDecision => {
  if (!input.current.idempotencyKeyHash || !input.existing) {
    return { status: 'new_request' };
  }

  const userId = input.userId.trim();
  if (
    !userId ||
    input.existing.userId !== userId ||
    input.existing.idempotencyKeyHash !== input.current.idempotencyKeyHash
  ) {
    return { status: 'blocked', code: 'audit_identity_mismatch' };
  }

  if (input.existing.requestFingerprint !== input.current.requestFingerprint) {
    return { status: 'conflict', code: 'idempotency_key_reused' };
  }

  return {
    status: 'replay',
    requestReference: input.existing.requestReference,
  };
};
