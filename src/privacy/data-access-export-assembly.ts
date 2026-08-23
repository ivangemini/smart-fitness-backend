import {
  DATA_ACCESS_EXPORT_COACH_PROJECTION_SCHEMA_VERSION as COACH_VERSION,
  DATA_ACCESS_EXPORT_COACH_SURFACE_ID as COACH_SURFACE,
  type DataAccessExportCoachProjection as CoachProjection,
} from './data-access-export-coach-projection.js';
import {
  DATA_ACCESS_EXPORT_HEALTH_PROJECTION_SCHEMA_VERSION as HEALTH_VERSION,
  DATA_ACCESS_EXPORT_HEALTH_SURFACE_ID as HEALTH_SURFACE,
  type DataAccessExportHealthProjection as HealthProjection,
} from './data-access-export-health-projection.js';
import {
  DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_PROJECTION_SCHEMA_VERSION as KNOWLEDGE_LEARNING_VERSION,
  DATA_ACCESS_EXPORT_KNOWLEDGE_LEARNING_SURFACE_ID as KNOWLEDGE_LEARNING_SURFACE,
  type DataAccessExportKnowledgeLearningProjection as KnowledgeLearningProjection,
} from './data-access-export-knowledge-learning-projection.js';
import {
  DATA_ACCESS_EXPORT_LABS_PROJECTION_SCHEMA_VERSION as LABS_VERSION,
  DATA_ACCESS_EXPORT_LABS_SURFACE_ID as LABS_SURFACE,
  type DataAccessExportLabsProjection as LabsProjection,
} from './data-access-export-labs-projection.js';
import {
  DATA_ACCESS_EXPORT_NUTRITION_PROJECTION_SCHEMA_VERSION as NUTRITION_VERSION,
  DATA_ACCESS_EXPORT_NUTRITION_SURFACE_ID as NUTRITION_SURFACE,
  type DataAccessExportNutritionProjection as NutritionProjection,
} from './data-access-export-nutrition-projection.js';
import type { DataAccessExportSurfaceId } from './data-access-export-preparation.js';
import {
  DATA_ACCESS_EXPORT_PROFILE_PROJECTION_SCHEMA_VERSION as PROFILE_VERSION,
  DATA_ACCESS_EXPORT_PROFILE_SURFACE_ID as PROFILE_SURFACE,
  type DataAccessExportProfileProjection as ProfileProjection,
} from './data-access-export-profile-projection.js';
import {
  DATA_ACCESS_EXPORT_PROGRESS_PROJECTION_SCHEMA_VERSION as PROGRESS_VERSION,
  DATA_ACCESS_EXPORT_PROGRESS_SURFACE_ID as PROGRESS_SURFACE,
  type DataAccessExportProgressProjection as ProgressProjection,
} from './data-access-export-progress-projection.js';
import {
  DATA_ACCESS_EXPORT_SOCIAL_SCHEMA_VERSION as SOCIAL_VERSION,
  DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID as SOCIAL_SURFACE,
  type DataAccessExportSocialCompleteProjection as SocialProjection,
} from './data-access-export-social-complete-projection.js';
import {
  DATA_ACCESS_EXPORT_TRAINER_COLLABORATION_PROJECTION_SCHEMA_VERSION as TRAINER_COLLABORATION_VERSION,
  DATA_ACCESS_EXPORT_TRAINER_COLLABORATION_SURFACE_ID as TRAINER_COLLABORATION_SURFACE,
  type DataAccessExportTrainerCollaborationProjection as TrainerCollaborationProjection,
} from './data-access-export-trainer-collaboration-projection.js';
import {
  DATA_ACCESS_EXPORT_WORKOUTS_PROJECTION_SCHEMA_VERSION as WORKOUTS_VERSION,
  DATA_ACCESS_EXPORT_WORKOUTS_SURFACE_ID as WORKOUTS_SURFACE,
  type DataAccessExportWorkoutsProjection as WorkoutsProjection,
} from './data-access-export-workouts-projection.js';

export const DATA_ACCESS_EXPORT_ASSEMBLY_SCHEMA_VERSION = 1 as const;

export const DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS = [
  PROFILE_SURFACE,
  WORKOUTS_SURFACE,
  NUTRITION_SURFACE,
  PROGRESS_SURFACE,
  HEALTH_SURFACE,
  LABS_SURFACE,
  COACH_SURFACE,
  KNOWLEDGE_LEARNING_SURFACE,
  SOCIAL_SURFACE,
  TRAINER_COLLABORATION_SURFACE,
] as const satisfies readonly DataAccessExportSurfaceId[];

export type DataAccessExportCandidateSurfaceId =
  (typeof DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS)[number];

type ProjectionBySurfaceId = {
  profile_and_account_metadata: ProfileProjection;
  workouts_programs_and_exercises: WorkoutsProjection;
  nutrition_and_meal_data: NutritionProjection;
  progress_measurements_and_weight: ProgressProjection;
  limitations_recovery_and_safety_context: HealthProjection;
  laboratory_results_and_documents: LabsProjection;
  coach_reviews_proposals_and_run_history: CoachProjection;
  knowledge_learning_state_and_completion_evidence: KnowledgeLearningProjection;
  social_relationships_and_account_activity: SocialProjection;
  trainer_collaboration_relationships_and_scope_history: TrainerCollaborationProjection;
};

export type DataAccessExportCandidateProjection =
  ProjectionBySurfaceId[DataAccessExportCandidateSurfaceId];

type ProjectionLoader<Projection> = (input: {
  userId: string;
}) => Promise<Projection>;

export type DataAccessExportProjectionLoaders = Partial<{
  [SurfaceId in DataAccessExportCandidateSurfaceId]: ProjectionLoader<
    ProjectionBySurfaceId[SurfaceId]
  >;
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
  profile_and_account_metadata: PROFILE_VERSION,
  workouts_programs_and_exercises: WORKOUTS_VERSION,
  nutrition_and_meal_data: NUTRITION_VERSION,
  progress_measurements_and_weight: PROGRESS_VERSION,
  limitations_recovery_and_safety_context: HEALTH_VERSION,
  laboratory_results_and_documents: LABS_VERSION,
  coach_reviews_proposals_and_run_history: COACH_VERSION,
  knowledge_learning_state_and_completion_evidence: KNOWLEDGE_LEARNING_VERSION,
  social_relationships_and_account_activity: SOCIAL_VERSION,
  trainer_collaboration_relationships_and_scope_history:
    TRAINER_COLLABORATION_VERSION,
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
  loader: ProjectionLoader<DataAccessExportCandidateProjection>,
): Promise<DataAccessExportCandidateProjection | null> => {
  const projection = await loader({ userId });
  if (
    projection.surfaceId !== surfaceId ||
    projection.schemaVersion !==
      EXPECTED_SCHEMA_VERSION_BY_SURFACE_ID[surfaceId]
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
      projection = await loadProjection(
        surfaceId,
        userId,
        loader as ProjectionLoader<DataAccessExportCandidateProjection>,
      );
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
