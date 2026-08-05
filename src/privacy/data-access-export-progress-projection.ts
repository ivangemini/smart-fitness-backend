import type { DataAccessExportProgressRecords } from '../repositories/data-access-export-progress-repository.js';

export const DATA_ACCESS_EXPORT_PROGRESS_PROJECTION_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_PROGRESS_SURFACE_ID =
  'progress_measurements_and_weight' as const;

export type DataAccessExportProgressProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_PROGRESS_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_PROGRESS_SURFACE_ID;
  weightHistory: readonly {
    measuredAt: string;
    value: number;
    unit: string;
    source: string | null;
    notes: string | null;
    recordedAt: string;
  }[];
  bodyMeasurements: readonly {
    measuredAt: string;
    measurementType: string;
    bodyPart: string | null;
    value: number;
    unit: string;
    notes: string | null;
    recordedAt: string;
  }[];
};

export const projectDataAccessExportProgress = (
  records: DataAccessExportProgressRecords,
): DataAccessExportProgressProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_PROGRESS_PROJECTION_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_PROGRESS_SURFACE_ID,
  weightHistory: records.weights.map((weight) => ({
    measuredAt: weight.measuredAt.toISOString(),
    value: weight.value,
    unit: weight.unit,
    source: weight.source,
    notes: weight.notes,
    recordedAt: weight.createdAt.toISOString(),
  })),
  bodyMeasurements: records.bodyMeasurements.map((measurement) => ({
    measuredAt: measurement.measuredAt.toISOString(),
    measurementType: measurement.measurementType,
    bodyPart: measurement.bodyPart,
    value: measurement.value,
    unit: measurement.unit,
    notes: measurement.notes,
    recordedAt: measurement.createdAt.toISOString(),
  })),
});
