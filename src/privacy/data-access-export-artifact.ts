import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

import {
  DATA_ACCESS_EXPORT_EXECUTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES,
  type DataAccessExportExecutionResult,
} from './data-access-export-execution.js';

export const DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE =
  'application/json' as const;
export const DATA_ACCESS_EXPORT_ARTIFACT_FILENAME =
  'smart-fitness-data-export.json' as const;

type AssembledExecution = Extract<
  DataAccessExportExecutionResult,
  { status: 'assembled' }
>;

export type DataAccessExportJsonArtifact = {
  artifactSchemaVersion: typeof DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION;
  mediaType: typeof DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE;
  filename: typeof DATA_ACCESS_EXPORT_ARTIFACT_FILENAME;
  byteLength: number;
  sha256: string;
  bytes: Buffer;
};

export type DataAccessExportArtifactResult =
  | { status: 'generated'; artifact: DataAccessExportJsonArtifact }
  | {
      status: 'blocked';
      code:
        | 'execution_invalid'
        | 'artifact_serialization_unavailable'
        | 'execution_size_mismatch';
    };

export const generateDataAccessExportJsonArtifact = (
  execution: AssembledExecution,
): DataAccessExportArtifactResult => {
  if (
    execution.executionSchemaVersion !==
      DATA_ACCESS_EXPORT_EXECUTION_SCHEMA_VERSION ||
    !Number.isSafeInteger(execution.serializedBytes) ||
    execution.serializedBytes <= 0 ||
    execution.serializedBytes > DATA_ACCESS_EXPORT_MAX_ASSEMBLED_JSON_BYTES
  ) {
    return { status: 'blocked', code: 'execution_invalid' };
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(JSON.stringify(execution.assembly), 'utf8');
  } catch {
    return {
      status: 'blocked',
      code: 'artifact_serialization_unavailable',
    };
  }

  if (bytes.byteLength !== execution.serializedBytes) {
    return { status: 'blocked', code: 'execution_size_mismatch' };
  }

  return {
    status: 'generated',
    artifact: {
      artifactSchemaVersion: DATA_ACCESS_EXPORT_ARTIFACT_SCHEMA_VERSION,
      mediaType: DATA_ACCESS_EXPORT_ARTIFACT_MEDIA_TYPE,
      filename: DATA_ACCESS_EXPORT_ARTIFACT_FILENAME,
      byteLength: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes,
    },
  };
};
