import type { DataAccessExportRequestRow } from '../schema/data-access-export-requests.js';
import {
  generateDataAccessExportJsonArtifact,
  type DataAccessExportArtifactResult,
  type DataAccessExportJsonArtifact,
} from './data-access-export-artifact.js';
import type { DataAccessExportProjectionLoaders } from './data-access-export-assembly.js';
import type { DataAccessExportAuditMetadata } from './data-access-export-audit.js';
import { committedDataAccessExportRequestToAudit } from './data-access-export-committed-request.js';
import {
  executeAuditedDataAccessExportAssembly,
  type DataAccessExportExecutionResult,
} from './data-access-export-execution.js';

export type DataAccessExportCommittedRequestReader = {
  getOwnedByRequestReference(
    userId: string,
    requestReference: string,
  ): Promise<DataAccessExportRequestRow | null>;
};

type ExecutionBlocked = Extract<
  DataAccessExportExecutionResult,
  { status: 'blocked' }
>;
type ArtifactBlocked = Extract<
  DataAccessExportArtifactResult,
  { status: 'blocked' }
>;

export type DataAccessExportCommittedArtifactBuildResult =
  | {
      status: 'generated';
      audit: DataAccessExportAuditMetadata;
      artifact: DataAccessExportJsonArtifact;
    }
  | { status: 'blocked'; code: 'committed_request_not_found' }
  | { status: 'blocked'; code: 'committed_request_unavailable' }
  | { status: 'blocked'; code: 'committed_request_invalid' }
  | {
      status: 'blocked';
      code: 'execution_blocked';
      executionCode: ExecutionBlocked['code'];
      surfaceId?: ExecutionBlocked['surfaceId'];
    }
  | {
      status: 'blocked';
      code: 'artifact_blocked';
      artifactCode: ArtifactBlocked['code'];
    };

export const buildCommittedDataAccessExportArtifact = async (input: {
  authenticatedUserId: string;
  requestReference: string;
  requests: DataAccessExportCommittedRequestReader;
  loaders: DataAccessExportProjectionLoaders;
  maxSerializedBytes?: number | undefined;
}): Promise<DataAccessExportCommittedArtifactBuildResult> => {
  const authenticatedUserId = input.authenticatedUserId.trim();
  const requestReference = input.requestReference.trim();
  if (!authenticatedUserId || !requestReference) {
    return { status: 'blocked', code: 'committed_request_invalid' };
  }

  let row: DataAccessExportRequestRow | null;
  try {
    row = await input.requests.getOwnedByRequestReference(
      authenticatedUserId,
      requestReference,
    );
  } catch {
    return { status: 'blocked', code: 'committed_request_unavailable' };
  }
  if (!row) return { status: 'blocked', code: 'committed_request_not_found' };

  const audit = committedDataAccessExportRequestToAudit({
    authenticatedUserId,
    requestReference,
    row,
  });
  if (!audit) return { status: 'blocked', code: 'committed_request_invalid' };

  const execution = await executeAuditedDataAccessExportAssembly({
    audit,
    loaders: input.loaders,
    maxSerializedBytes: input.maxSerializedBytes,
  });
  if (execution.status === 'blocked') {
    return {
      status: 'blocked',
      code: 'execution_blocked',
      executionCode: execution.code,
      ...(execution.surfaceId ? { surfaceId: execution.surfaceId } : {}),
    };
  }

  const artifact = generateDataAccessExportJsonArtifact(execution);
  if (artifact.status === 'blocked') {
    return {
      status: 'blocked',
      code: 'artifact_blocked',
      artifactCode: artifact.code,
    };
  }

  return {
    status: 'generated',
    audit,
    artifact: artifact.artifact,
  };
};
