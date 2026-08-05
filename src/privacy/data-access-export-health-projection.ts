import type { DataAccessExportHealthRecords } from '../repositories/data-access-export-health-repository.js';

export const DATA_ACCESS_EXPORT_HEALTH_PROJECTION_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_HEALTH_SURFACE_ID =
  'limitations_recovery_and_safety_context' as const;

const toDateOnly = (value: Date | null): string | null =>
  value ? value.toISOString().slice(0, 10) : null;

export type DataAccessExportHealthProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_HEALTH_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_HEALTH_SURFACE_ID;
  limitations: readonly {
    kind: string;
    bodyRegion: string;
    side: string;
    severity: string;
    status: string;
    trainingImpact: string;
    movementPatterns: readonly string[];
    onsetDate: string | null;
    resolvedDate: string | null;
    notes: string | null;
    recordedAt: string;
  }[];
  recoveryCheckIns: readonly {
    recordedAt: string;
    sleepDurationHours: number | null;
    sleepQuality: number | null;
    fatigue: number | null;
    soreness: number | null;
    stress: number | null;
    painInterference: number | null;
    readiness: number | null;
    notes: string | null;
    createdAt: string;
  }[];
};

export const projectDataAccessExportHealth = (
  records: DataAccessExportHealthRecords,
): DataAccessExportHealthProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_HEALTH_PROJECTION_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_HEALTH_SURFACE_ID,
  limitations: records.limitations.map((limitation) => ({
    kind: limitation.kind,
    bodyRegion: limitation.bodyRegion,
    side: limitation.side,
    severity: limitation.severity,
    status: limitation.status,
    trainingImpact: limitation.trainingImpact,
    movementPatterns: [...limitation.movementPatterns],
    onsetDate: toDateOnly(limitation.onsetDate),
    resolvedDate: toDateOnly(limitation.resolvedDate),
    notes: limitation.notes,
    recordedAt: limitation.createdAt.toISOString(),
  })),
  recoveryCheckIns: records.recoveryCheckIns.map((checkIn) => ({
    recordedAt: checkIn.recordedAt.toISOString(),
    sleepDurationHours: checkIn.sleepDurationHours,
    sleepQuality: checkIn.sleepQuality,
    fatigue: checkIn.fatigue,
    soreness: checkIn.soreness,
    stress: checkIn.stress,
    painInterference: checkIn.painInterference,
    readiness: checkIn.readiness,
    notes: checkIn.notes,
    createdAt: checkIn.createdAt.toISOString(),
  })),
});
