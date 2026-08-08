import type { DataAccessExportRequestRow } from '../schema/data-access-export-requests.js';
import {
  DATA_ACCESS_EXPORT_AUDIT_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_REQUEST_REFERENCE_MAX_LENGTH,
  createDataAccessExportRequestIdentity,
  type DataAccessExportAuditMetadata,
} from './data-access-export-audit.js';
import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_SURFACE_IDS,
  type DataAccessExportSurfaceId,
} from './data-access-export-preparation.js';

const SHA256_PATTERN = /^[0-9a-f]{64}$/u;
const surfaceIdSet = new Set<string>(DATA_ACCESS_EXPORT_SURFACE_IDS);

const hasValidDate = (value: Date): boolean => Number.isFinite(value.getTime());

const parseCanonicalSurfaceIds = (
  values: readonly string[],
): readonly DataAccessExportSurfaceId[] | null => {
  if (
    values.length === 0 ||
    values.length > DATA_ACCESS_EXPORT_SURFACE_IDS.length
  ) {
    return null;
  }

  const parsed: DataAccessExportSurfaceId[] = [];
  for (const value of values) {
    if (!surfaceIdSet.has(value)) return null;
    parsed.push(value as DataAccessExportSurfaceId);
  }
  if (new Set(parsed).size !== parsed.length) return null;

  const selected = new Set(parsed);
  const canonical = DATA_ACCESS_EXPORT_SURFACE_IDS.filter((surfaceId) =>
    selected.has(surfaceId),
  );
  if (
    canonical.length !== parsed.length ||
    canonical.some((surfaceId, index) => surfaceId !== parsed[index])
  ) {
    return null;
  }
  return canonical;
};

export const committedDataAccessExportRequestToAudit = (input: {
  authenticatedUserId: string;
  requestReference: string;
  row: DataAccessExportRequestRow;
}): DataAccessExportAuditMetadata | null => {
  const authenticatedUserId = input.authenticatedUserId.trim();
  const requestReference = input.requestReference.trim();
  if (
    !authenticatedUserId ||
    !requestReference ||
    requestReference.length > DATA_ACCESS_EXPORT_REQUEST_REFERENCE_MAX_LENGTH ||
    input.row.userId !== authenticatedUserId ||
    input.row.requestReference !== requestReference ||
    input.row.auditSchemaVersion !== DATA_ACCESS_EXPORT_AUDIT_SCHEMA_VERSION ||
    input.row.preparationSchemaVersion !==
      DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION ||
    input.row.format !== 'json_v1' ||
    !SHA256_PATTERN.test(input.row.requestFingerprint) ||
    (input.row.idempotencyKeyHash !== null &&
      !SHA256_PATTERN.test(input.row.idempotencyKeyHash)) ||
    !hasValidDate(input.row.identityReverifiedAt) ||
    !hasValidDate(input.row.createdAt) ||
    input.row.identityReverifiedAt.getTime() > input.row.createdAt.getTime()
  ) {
    return null;
  }

  const canonicalSurfaceIds = parseCanonicalSurfaceIds(input.row.surfaceIds);
  if (!canonicalSurfaceIds) return null;

  const identity = createDataAccessExportRequestIdentity({
    userId: input.row.userId,
    request: {
      schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
      format: 'json_v1',
      surfaceIds: canonicalSurfaceIds,
    },
  });
  if (
    !identity ||
    identity.requestFingerprint !== input.row.requestFingerprint
  ) {
    return null;
  }

  return {
    auditSchemaVersion: DATA_ACCESS_EXPORT_AUDIT_SCHEMA_VERSION,
    preparationSchemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
    format: 'json_v1',
    canonicalSurfaceIds,
    requestFingerprint: input.row.requestFingerprint,
    idempotencyKeyHash: input.row.idempotencyKeyHash,
    userId: input.row.userId,
    requestReference: input.row.requestReference,
    createdAt: input.row.createdAt.toISOString(),
    identityReverifiedAt: input.row.identityReverifiedAt.toISOString(),
    reusableAuthorizationStored: false,
  };
};
