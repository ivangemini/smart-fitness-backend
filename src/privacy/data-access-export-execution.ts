import { Buffer } from 'node:buffer';

import type { DataAccessExportAuditMetadata } from './data-access-export-audit.js';
import {
  assembleDataAccessExport,
  type DataAccessExportAssembly,
  type DataAccessExportProjectionLoaders,
} from './data-access-export-assembly.js';
import type { DataAccessExportSurfaceId } from './data-access-export-preparation.js';

export const DATA_ACCESS_EXPORT_EXECUTION_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES = 8 * 1024 * 1024;

export type DataAccessExportExecutionResult =
  | {
      status: 'assembled';
      executionSchemaVersion: typeof DATA_ACCESS_EXPORT_EXECUTION_SCHEMA_VERSION;
      serializedBytes: number;
      assembly: DataAccessExportAssembly;
    }
  | {
      status: 'blocked';
      code:
        | 'request_invalid'
        | 'surface_not_candidate_export'
        | 'projection_loader_unavailable'
        | 'projection_unavailable'
        | 'projection_contract_mismatch'
        | 'serialization_unavailable'
        | 'assembly_too_large';
      surfaceId?: DataAccessExportSurfaceId;
    };

const normalizeMaxSerializedBytes = (
  value: number | undefined,
): number | null => {
  if (value === undefined) return DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES;
  if (
    !Number.isSafeInteger(value) ||
    value <= 0 ||
    value > DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES
  ) {
    return null;
  }
  return value;
};

export const executeAuditedDataAccessExportAssembly = async (input: {
  audit: DataAccessExportAuditMetadata;
  loaders: DataAccessExportProjectionLoaders;
  maxSerializedBytes?: number | undefined;
}): Promise<DataAccessExportExecutionResult> => {
  const maxSerializedBytes = normalizeMaxSerializedBytes(
    input.maxSerializedBytes,
  );
  if (
    !maxSerializedBytes ||
    input.audit.reusableAuthorizationStored !== false
  ) {
    return { status: 'blocked', code: 'request_invalid' };
  }

  const assemblyResult = await assembleDataAccessExport({
    userId: input.audit.userId,
    selectedSurfaceIds: input.audit.canonicalSurfaceIds,
    loaders: input.loaders,
  });
  if (assemblyResult.status === 'blocked') return assemblyResult;

  let serializedBytes: number;
  try {
    serializedBytes = Buffer.byteLength(
      JSON.stringify(assemblyResult.assembly),
      'utf8',
    );
  } catch {
    return { status: 'blocked', code: 'serialization_unavailable' };
  }

  if (serializedBytes > maxSerializedBytes) {
    return { status: 'blocked', code: 'assembly_too_large' };
  }

  return {
    status: 'assembled',
    executionSchemaVersion: DATA_ACCESS_EXPORT_EXECUTION_SCHEMA_VERSION,
    serializedBytes,
    assembly: assemblyResult.assembly,
  };
};
