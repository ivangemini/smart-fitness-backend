import type { DataAccessExportCoachRunRecord } from '../repositories/data-access-export-coach-repository.js';
import {
  DATA_ACCESS_EXPORT_COACH_PROJECTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_COACH_SURFACE_ID,
  type DataAccessExportCoachProjection,
} from './data-access-export-coach-contract.js';

export {
  DATA_ACCESS_EXPORT_COACH_PROJECTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_COACH_SURFACE_ID,
  type DataAccessExportCoachProjection,
} from './data-access-export-coach-contract.js';

export const projectDataAccessExportCoach = (
  records: readonly DataAccessExportCoachRunRecord[],
): DataAccessExportCoachProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_COACH_PROJECTION_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_COACH_SURFACE_ID,
  runs: records.map((run) => ({
    domain: run.domain,
    requestType: run.requestType,
    status: run.status,
    requestedAt: run.requestedAt.toISOString(),
    startedAt: run.startedAt?.toISOString() ?? null,
    completedAt: run.completedAt?.toISOString() ?? null,
    outcome: run.outcome,
    stages: run.stages.map((stage) => ({
      sequence: stage.sequence,
      name: stage.name,
      status: stage.status,
      startedAt: stage.startedAt?.toISOString() ?? null,
      completedAt: stage.completedAt?.toISOString() ?? null,
    })),
  })),
});
