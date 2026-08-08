import {
  DATA_ACCESS_EXPORT_COACH_PROJECTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_COACH_SURFACE_ID,
  type DataAccessExportCoachProjection,
} from './data-access-export-coach-projection.js';
import {
  DATA_ACCESS_EXPORT_HEALTH_PROJECTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_HEALTH_SURFACE_ID,
  type DataAccessExportHealthProjection,
} from './data-access-export-health-projection.js';
import {
  DATA_ACCESS_EXPORT_NUTRITION_PROJECTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_NUTRITION_SURFACE_ID,
  type DataAccessExportNutritionProjection,
} from './data-access-export-nutrition-projection.js';
import type { DataAccessExportSurfaceId } from './data-access-export-preparation.js';
import {
  DATA_ACCESS_EXPORT_PROFILE_PROJECTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_PROFILE_SURFACE_ID,
  type DataAccessExportProfileProjection,
} from './data-access-export-profile-projection.js';
import {
  DATA_ACCESS_EXPORT_PROGRESS_PROJECTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_PROGRESS_SURFACE_ID,
  type DataAccessExportProgressProjection,
} from './data-access-export-progress-projection.js';
import {
  DATA_ACCESS_EXPORT_SOCIAL_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID,
  type DataAccessExportSocialCompleteProjection,
} from './data-access-export-social-complete-projection.js';
import {
  DATA_ACCESS_EXPORT_WORKOUTS_PROJECTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_WORKOUTS_SURFACE_ID,
  type DataAccessExportWorkoutsProjection,
} from './data-access-export-workouts-projection.js';

export const DATA_ACCESS_EXPORT_ASSEMBLY_SCHEMA_VERSION = 1 as const;

export const DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS = [
  DATA_ACCESS_EXPORT_PROFILE_SURFACE_ID,
  DATA_ACCESS_EXPORT_WORKOUTS_SURFACE_ID,
  DATA_ACCESS_EXPORT_NUTRITION_SURFACE_ID,
  DATA_ACCESS_EXPORT_PROGRESS_SURFACE_ID,
  DATA_ACCESS_EXPORT_HEALTH_SURFACE_ID,
  DATA_ACCESS_EXPORT_COACH_SURFACE_ID,
  DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID,
] as const satisfies readonly DataAccessExportSurfaceId[];

export type DataAccessExportCandidateSurfaceId =
  (typeof DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS)[number];

type DataAccessExportProjectionBySurfaceId = {
  profile_and_account_metadata: DataAccessExportProfileProjection;
  workouts_programs_and_exercises: DataAccessExportWorkoutsProjection;
  nutrition_and_meal_data: DataAccessExportNutritionProjection;
  progress_measurements_and_weight: DataAccessExportProgressProjection;
  limitations_recovery_and_safety_context: DataAccessExportHealthProjection;
  coach_reviews_proposals_and_run_history: DataAccessExportCoachProjection;
  social_relationships_and_account_activity: DataAccessExportSocialCompleteProjection;
};

export type DataAccessExportCandidateProjection =
  DataAccessExportProjectionBySurfaceId[DataAccessExportCandidateSurfaceId];

export type DataAccessExportProjectionLoaders = Partial<{
  [SurfaceId in DataAccessExportCandidateSurfaceId]: (input: {
    userId: string;
  }) => Promise<DataAccessExportProjectionBySurfaceId[SurfaceId]>;
}>;

export type DataAccessExportAssembly = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_ASSEMBLY_SCHEMA_VERSION;
  format: 'json_v1';
  surfaceIds: readonly DataAccessExportCandidateSurfaceId[];
  projections: readonly DataAccessExportCandidateProjection[];
};

export type DataAccessExportAssemblyResult =
  | {
      status: 'assembled';
      assembly: DataAccessExportAssembly;
    }
  | {
      status: 'blocked';
      code:
        | 'request_invalid'
        | 'surface_not_candidate_export'
        | 'projection_loader_unavailable'
        | 'projection_unavailable'
        | 'projection_contract_mismatch';
      surfaceId?: DataAccessExportSurfaceId;
    };

const EXPECTED_SCHEMA_VERSION_BY_SURFACE_ID: Readonly<
  Record<DataAccessExportCandidateSurfaceId, number>
> = {
  profile_and_account_metadata:
    DATA_ACCESS_EXPORT_PROFILE_PROJECTION_SCHEMA_VERSION,
  workouts_programs_and_exercises:
    DATA_ACCESS_EXPORT_WORKOUTS_PROJECTION_SCHEMA_VERSION,
  nutrition_and_meal_data:
    DATA_ACCESS_EXPORT_NUTRITION_PROJECTION_SCHEMA_VERSION,
  progress_measurements_and_weight:
    DATA_ACCESS_EXPORT_PROGRESS_PROJECTION_SCHEMA_VERSION,
  limitations_recovery_and_safety_context:
    DATA_ACCESS_EXPORT_HEALTH_PROJECTION_SCHEMA_VERSION,
  coach_reviews_proposals_and_run_history:
    DATA_ACCESS_EXPORT_COACH_PROJECTION_SCHEMA_VERSION,
  social_relationships_and_account_activity:
    DATA_ACCESS_EXPORT_SOCIAL_SCHEMA_VERSION,
};

const candidateSurfaceIdSet = new Set<DataAccessExportSurfaceId>(
  DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS,
);

const isCandidateSurfaceId = (
  surfaceId: DataAccessExportSurfaceId,
): surfaceId is DataAccessExportCandidateSurfaceId =>
  candidateSurfaceIdSet.has(surfaceId);

const hasDuplicateSurfaceIds = (
  surfaceIds: readonly DataAccessExportSurfaceId[],
): boolean => new Set(surfaceIds).size !== surfaceIds.length;

const orderSelectedSurfaceIds = (
  selectedSurfaceIds: readonly DataAccessExportCandidateSurfaceId[],
): DataAccessExportCandidateSurfaceId[] => {
  const selected = new Set<DataAccessExportCandidateSurfaceId>(
    selectedSurfaceIds,
  );
  return DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS.filter((surfaceId) =>
    selected.has(surfaceId),
  );
};

const loadProjection = async (
  surfaceId: DataAccessExportCandidateSurfaceId,
  userId: string,
  loader: NonNullable<
    DataAccessExportProjectionLoaders[DataAccessExportCandidateSurfaceId]
  >,
): Promise<DataAccessExportCandidateProjection | null> => {
  const projection = await loader({ userId });
  if (
    projection.surfaceId !== surfaceId ||
    projection.schemaVersion !== EXPECTED_SCHEMA_VERSION_BY_SURFACE_ID[surfaceId]
  ) {
    return null;
  }
  return projection;
};

export const assembleDataAccessExport = async (input: {
  userId: string;
  selectedSurfaceIds: readonly DataAccessExportSurfaceId[];
  loaders: DataAccessExportProjectionLoaders;
}): Promise<DataAccessExportAssemblyResult> => {
  const userId = input.userId.trim();
  if (
    !userId ||
    input.selectedSurfaceIds.length === 0 ||
    hasDuplicateSurfaceIds(input.selectedSurfaceIds)
  ) {
    return { status: 'blocked', code: 'request_invalid' };
  }

  for (const surfaceId of input.selectedSurfaceIds) {
    if (!isCandidateSurfaceId(surfaceId)) {
      return {
        status: 'blocked',
        code: 'surface_not_candidate_export',
        surfaceId,
      };
    }
  }

  const orderedSurfaceIds = orderSelectedSurfaceIds(
    input.selectedSurfaceIds as readonly DataAccessExportCandidateSurfaceId[],
  );

  for (const surfaceId of orderedSurfaceIds) {
    if (!input.loaders[surfaceId]) {
      return {
        status: 'blocked',
        code: 'projection_loader_unavailable',
        surfaceId,
      };
    }
  }

  const projections: DataAccessExportCandidateProjection[] = [];
  for (const surfaceId of orderedSurfaceIds) {
    const loader = input.loaders[surfaceId];
    if (!loader) {
      return {
        status: 'blocked',
        code: 'projection_loader_unavailable',
        surfaceId,
      };
    }

    let projection: DataAccessExportCandidateProjection | null;
    try {
      projection = await loadProjection(surfaceId, userId, loader);
    } catch {
      return {
        status: 'blocked',
        code: 'projection_unavailable',
        surfaceId,
      };
    }

    if (!projection) {
      return {
        status: 'blocked',
        code: 'projection_contract_mismatch',
        surfaceId,
      };
    }
    projections.push(projection);
  }

  return {
    status: 'assembled',
    assembly: {
      schemaVersion: DATA_ACCESS_EXPORT_ASSEMBLY_SCHEMA_VERSION,
      format: 'json_v1',
      surfaceIds: orderedSurfaceIds,
      projections,
    },
  };
};
