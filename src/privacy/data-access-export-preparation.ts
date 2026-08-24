import {
  DATA_ACCESS_EXPORT_SURFACE_IDS,
  DATA_ACCESS_EXPORT_TABLE_POLICIES,
  type DataAccessExportDisposition,
  type DataAccessExportRowScope,
  type DataAccessExportSurfaceId,
  type DataAccessExportTablePolicy,
} from './data-access-export-table-policies.js';

export {
  DATA_ACCESS_EXPORT_SURFACE_IDS,
  DATA_ACCESS_EXPORT_TABLE_POLICIES,
  type DataAccessExportDisposition,
  type DataAccessExportRowScope,
  type DataAccessExportSurfaceId,
  type DataAccessExportTablePolicy,
};

export const DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION = 1 as const;

export type DataAccessExportPreparationRequest = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION;
  format: 'json_v1';
  surfaceIds: readonly DataAccessExportSurfaceId[];
};

export type DataAccessExportPreparationIssueCode =
  | 'assembly_not_integrated'
  | 'mixed_policy_projection_unreviewed'
  | 'mobile_companion_export_not_implemented'
  | 'provider_disposition_unresolved'
  | 'rate_limit_not_integrated'
  | 'secure_delivery_not_implemented';

export type DataAccessExportPreparationResult =
  | {
      status: 'rejected';
      code:
        | 'identity_reverification_failed'
        | 'identity_reverification_unavailable'
        | 'request_invalid';
    }
  | {
      status: 'blocked';
      schemaVersion: typeof DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION;
      format: 'json_v1';
      identityReverified: true;
      reusableAuthorization: false;
      selectedSurfaceIds: readonly DataAccessExportSurfaceId[];
      tablePolicies: readonly DataAccessExportTablePolicy[];
      issueCodes: readonly DataAccessExportPreparationIssueCode[];
    };

export type VerifyCurrentPassword = (input: {
  userId: string;
  password: string;
}) => Promise<boolean>;

const REQUEST_KEYS = ['format', 'schemaVersion', 'surfaceIds'] as const;
const ALWAYS_BLOCKED_ISSUES: readonly DataAccessExportPreparationIssueCode[] = [
  'assembly_not_integrated',
  'mobile_companion_export_not_implemented',
  'rate_limit_not_integrated',
  'secure_delivery_not_implemented',
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const hasExactKeys = (value: Record<string, unknown>): boolean => {
  const keys = Object.keys(value).sort();
  const expected = [...REQUEST_KEYS].sort();
  return (
    keys.length === expected.length &&
    keys.every((key, index) => key === expected[index])
  );
};

export const parseDataAccessExportPreparationRequest = (
  value: unknown,
): DataAccessExportPreparationRequest | null => {
  if (!isRecord(value) || !hasExactKeys(value)) return null;
  if (
    value.schemaVersion !== DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION ||
    value.format !== 'json_v1' ||
    !Array.isArray(value.surfaceIds) ||
    value.surfaceIds.length === 0
  ) {
    return null;
  }

  const uniqueSurfaceIds = new Set<string>();
  for (const surfaceId of value.surfaceIds) {
    if (
      typeof surfaceId !== 'string' ||
      !DATA_ACCESS_EXPORT_SURFACE_IDS.includes(
        surfaceId as DataAccessExportSurfaceId,
      ) ||
      uniqueSurfaceIds.has(surfaceId)
    ) {
      return null;
    }
    uniqueSurfaceIds.add(surfaceId);
  }

  return value as DataAccessExportPreparationRequest;
};

export const prepareDataAccessExport = async (input: {
  userId: string;
  password: string;
  request: unknown;
  verifyCurrentPassword: VerifyCurrentPassword;
}): Promise<DataAccessExportPreparationResult> => {
  const request = parseDataAccessExportPreparationRequest(input.request);
  const userId = input.userId.trim();
  if (!request || !userId || !input.password) {
    return { status: 'rejected', code: 'request_invalid' };
  }

  let passwordVerified: boolean;
  try {
    passwordVerified = await input.verifyCurrentPassword({
      userId,
      password: input.password,
    });
  } catch {
    return {
      status: 'rejected',
      code: 'identity_reverification_unavailable',
    };
  }

  if (!passwordVerified) {
    return { status: 'rejected', code: 'identity_reverification_failed' };
  }

  const selectedSurfaceIds = [...request.surfaceIds];
  const tablePolicies = DATA_ACCESS_EXPORT_TABLE_POLICIES.filter(
    (policy) =>
      policy.surfaceId !== null &&
      selectedSurfaceIds.includes(policy.surfaceId),
  );
  const issueCodes = [...ALWAYS_BLOCKED_ISSUES];

  if (
    tablePolicies.some((policy) => policy.rowScope === 'mixed_policy_review')
  ) {
    issueCodes.push('mixed_policy_projection_unreviewed');
  }
  if (selectedSurfaceIds.includes('provider_and_operational_copies')) {
    issueCodes.push('provider_disposition_unresolved');
  }

  return {
    status: 'blocked',
    schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
    format: 'json_v1',
    identityReverified: true,
    reusableAuthorization: false,
    selectedSurfaceIds,
    tablePolicies,
    issueCodes,
  };
};
