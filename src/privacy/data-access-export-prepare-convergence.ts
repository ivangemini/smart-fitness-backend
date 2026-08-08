import type { DataAccessExportAuditIntegrationResult } from './data-access-export-audit-integration.js';
import type { DataAccessExportPreparationResult } from './data-access-export-preparation.js';

export type PreparedDataAccessExportConvergenceResult =
  | {
      status: 'available';
      artifactReference: string;
      expiresAt: string;
      replay: boolean;
    }
  | { status: 'blocked'; retryable: boolean };

export type PreparedDataAccessExportConvergence = (input: {
  userId: string;
  requestReference: string;
}) => Promise<PreparedDataAccessExportConvergenceResult>;

type RecordedAudit = Extract<
  DataAccessExportAuditIntegrationResult,
  { status: 'recorded' }
>;
type PreparedResult = Extract<
  DataAccessExportPreparationResult,
  { status: 'blocked' }
>;

export type PreparedDataAccessExportCompositionResult =
  | { status: 'not_composed' }
  | {
      status: 'available';
      dataExport: {
        schemaVersion: PreparedResult['schemaVersion'];
        format: PreparedResult['format'];
        status: 'available';
        artifactReference: string;
        expiresAt: string;
        replayed: boolean;
        reusableAuthorization: false;
        selectedSurfaceIds: PreparedResult['selectedSurfaceIds'];
      };
    }
  | { status: 'blocked'; retryable: boolean }
  | { status: 'unavailable' };

export const composePreparedDataAccessExport = async (input: {
  userId: string;
  audit: RecordedAudit;
  preparation: PreparedResult;
  converge?: PreparedDataAccessExportConvergence;
}): Promise<PreparedDataAccessExportCompositionResult> => {
  if (!input.converge) return { status: 'not_composed' };

  let convergence: PreparedDataAccessExportConvergenceResult;
  try {
    convergence = await input.converge({
      userId: input.userId,
      requestReference: input.audit.requestReference,
    });
  } catch {
    return { status: 'unavailable' };
  }

  if (convergence.status === 'blocked') {
    return {
      status: 'blocked',
      retryable: convergence.retryable,
    };
  }

  return {
    status: 'available',
    dataExport: {
      schemaVersion: input.preparation.schemaVersion,
      format: input.preparation.format,
      status: 'available',
      artifactReference: convergence.artifactReference,
      expiresAt: convergence.expiresAt,
      replayed: input.audit.replayed || convergence.replay,
      reusableAuthorization: false,
      selectedSurfaceIds: input.preparation.selectedSurfaceIds,
    },
  };
};
