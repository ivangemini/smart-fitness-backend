import type { Database } from '../db/client.js';
import type { RepositoryDb } from '../db/repository.js';
import type { KnowledgeLearningState } from '../modules/knowledge/index.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import { DataAccessExportCoachRepository } from '../repositories/data-access-export-coach-repository.js';
import { DataAccessExportDeliveryRepository } from '../repositories/data-access-export-delivery-repository.js';
import { DataAccessExportHealthRepository } from '../repositories/data-access-export-health-repository.js';
import { DataAccessExportKnowledgeLearningRepository } from '../repositories/data-access-export-knowledge-learning-repository.js';
import { DataAccessExportLabsRepository } from '../repositories/data-access-export-labs-repository.js';
import { DataAccessExportNutritionRepository } from '../repositories/data-access-export-nutrition-repository.js';
import { DataAccessExportProfileRepository } from '../repositories/data-access-export-profile-repository.js';
import { DataAccessExportProgressRepository } from '../repositories/data-access-export-progress-repository.js';
import { DataAccessExportSocialCompleteRepository } from '../repositories/data-access-export-social-complete-repository.js';
import { DataAccessExportTrainerCollaborationRepository } from '../repositories/data-access-export-trainer-collaboration-repository.js';
import { DataAccessExportWorkoutsRepository } from '../repositories/data-access-export-workouts-repository.js';
import { KnowledgeLearningStateRepository } from '../repositories/knowledge-learning-state-repository.js';
import { KnowledgeReadRepository } from '../repositories/knowledge-read-repository.js';
import { KnowledgeLearningStateService } from '../services/knowledge/knowledge-learning-state-service.js';
import type { DataAccessExportProjectionLoaders } from './data-access-export-assembly.js';
import type { DataAccessExportCommittedRequestReader } from './data-access-export-committed-artifact.js';
import { projectDataAccessExportCoach } from './data-access-export-coach-projection.js';
import { projectDataAccessExportHealth } from './data-access-export-health-projection.js';
import { projectDataAccessExportKnowledgeLearning } from './data-access-export-knowledge-learning-projection.js';
import { projectDataAccessExportLabs } from './data-access-export-labs-projection.js';
import { projectDataAccessExportNutrition } from './data-access-export-nutrition-projection.js';
import type { PreparedDataAccessExportConvergence } from './data-access-export-prepare-convergence.js';
import { projectDataAccessExportProfile } from './data-access-export-profile-projection.js';
import { projectDataAccessExportProgress } from './data-access-export-progress-projection.js';
import { createSharedSnapshotDataAccessExportArtifactBuilder } from './data-access-export-shared-snapshot-builder.js';
import { projectDataAccessExportSocial } from './data-access-export-social-complete-projection.js';
import { projectDataAccessExportTrainerCollaboration } from './data-access-export-trainer-collaboration-projection.js';
import {
  convergeCommittedDataAccessExportStorage,
  type DataAccessExportCommittedArtifactBuilder,
  type DataAccessExportConvergenceStore,
} from './data-access-export-storage-convergence.js';
import { projectDataAccessExportWorkouts } from './data-access-export-workouts-projection.js';

type DataAccessExportKnowledgeLearningSource = Pick<
  DataAccessExportKnowledgeLearningRepository,
  'loadForUser'
> & {
  listCurrentStatesForUser: (
    userId: string,
  ) => Promise<readonly KnowledgeLearningState[]>;
};

export type DataAccessExportProjectionSources = {
  profile: Pick<DataAccessExportProfileRepository, 'loadForUser'>;
  workouts: Pick<DataAccessExportWorkoutsRepository, 'loadForUser'>;
  nutrition: Pick<DataAccessExportNutritionRepository, 'loadForUser'>;
  progress: Pick<DataAccessExportProgressRepository, 'loadForUser'>;
  health: Pick<DataAccessExportHealthRepository, 'loadForUser'>;
  labs: Pick<DataAccessExportLabsRepository, 'loadForUser'>;
  coach: Pick<DataAccessExportCoachRepository, 'loadForUser'>;
  knowledgeLearning?: DataAccessExportKnowledgeLearningSource;
  social: Pick<DataAccessExportSocialCompleteRepository, 'loadForUser'>;
  trainerCollaboration: Pick<
    DataAccessExportTrainerCollaborationRepository,
    'loadForUser'
  >;
};

const requireOwnedRecords = <Records>(records: Records | null): Records => {
  if (records === null) {
    throw new Error('Data-access export owner source is unavailable');
  }
  return records;
};

export const createDataAccessExportProjectionLoaders = (
  sources: DataAccessExportProjectionSources,
): DataAccessExportProjectionLoaders => ({
  profile_and_account_metadata: async ({ userId }) =>
    projectDataAccessExportProfile(
      requireOwnedRecords(await sources.profile.loadForUser(userId)),
    ),
  workouts_programs_and_exercises: async ({ userId }) =>
    projectDataAccessExportWorkouts(
      requireOwnedRecords(await sources.workouts.loadForUser(userId)),
    ),
  nutrition_and_meal_data: async ({ userId }) =>
    projectDataAccessExportNutrition(
      requireOwnedRecords(await sources.nutrition.loadForUser(userId)),
    ),
  progress_measurements_and_weight: async ({ userId }) =>
    projectDataAccessExportProgress(
      requireOwnedRecords(await sources.progress.loadForUser(userId)),
    ),
  limitations_recovery_and_safety_context: async ({ userId }) =>
    projectDataAccessExportHealth(
      requireOwnedRecords(await sources.health.loadForUser(userId)),
    ),
  laboratory_results_and_documents: async ({ userId }) =>
    projectDataAccessExportLabs(
      requireOwnedRecords(await sources.labs.loadForUser(userId)),
    ),
  coach_reviews_proposals_and_run_history: async ({ userId }) =>
    projectDataAccessExportCoach(
      requireOwnedRecords(await sources.coach.loadForUser(userId)),
    ),
  ...(sources.knowledgeLearning
    ? {
        knowledge_learning_state_and_completion_evidence: async ({
          userId,
        }: {
          userId: string;
        }) => {
          const records = requireOwnedRecords(
            await sources.knowledgeLearning!.loadForUser(userId),
          );
          const currentStates =
            await sources.knowledgeLearning!.listCurrentStatesForUser(userId);
          return projectDataAccessExportKnowledgeLearning(
            records,
            currentStates,
          );
        },
      }
    : {}),
  social_relationships_and_account_activity: async ({ userId }) =>
    projectDataAccessExportSocial(
      requireOwnedRecords(await sources.social.loadForUser(userId)),
    ),
  trainer_collaboration_relationships_and_scope_history: async ({ userId }) =>
    projectDataAccessExportTrainerCollaboration(
      requireOwnedRecords(
        await sources.trainerCollaboration.loadForUser(userId),
      ),
      userId,
    ),
});

type DataAccessExportGenerationRuntimeCommonDependencies = {
  store: DataAccessExportConvergenceStore;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
  retentionMs?: number | undefined;
};

export type DataAccessExportGenerationRuntimeDependencies =
  DataAccessExportGenerationRuntimeCommonDependencies &
    (
      | {
          artifactBuilder: DataAccessExportCommittedArtifactBuilder;
          requests?: never;
          loaders?: never;
        }
      | {
          artifactBuilder?: undefined;
          requests: DataAccessExportCommittedRequestReader;
          loaders: DataAccessExportProjectionLoaders;
        }
    );

export const createPreparedDataAccessExportConvergenceFromDependencies =
  (
    dependencies: DataAccessExportGenerationRuntimeDependencies,
  ): PreparedDataAccessExportConvergence =>
  async ({ userId, requestReference }) => {
    const buildDependencies = dependencies.artifactBuilder
      ? { artifactBuilder: dependencies.artifactBuilder }
      : { requests: dependencies.requests, loaders: dependencies.loaders };
    const result = await convergeCommittedDataAccessExportStorage({
      authenticatedUserId: userId,
      requestReference,
      ...buildDependencies,
      store: dependencies.store,
      storage: dependencies.storage,
      ...(dependencies.now ? { now: dependencies.now } : {}),
      ...(dependencies.retentionMs !== undefined
        ? { retentionMs: dependencies.retentionMs }
        : {}),
    });

    if (result.status === 'available') {
      return {
        status: 'available',
        artifactReference: result.artifactReference,
        expiresAt: result.expiresAt,
        replay: result.replay,
      };
    }
    return { status: 'blocked', retryable: result.retryable };
  };

export const createDataAccessExportSnapshotProjectionLoaders = (
  snapshotDb: RepositoryDb,
): DataAccessExportProjectionLoaders => {
  const snapshotOptions = { snapshotMode: 'existing_snapshot' } as const;
  const knowledgeLearningRecords =
    new DataAccessExportKnowledgeLearningRepository(
      snapshotDb,
      snapshotOptions,
    );
  const knowledgeLearningStateService = new KnowledgeLearningStateService(
    new KnowledgeReadRepository(snapshotDb),
    new KnowledgeLearningStateRepository(snapshotDb),
  );

  return createDataAccessExportProjectionLoaders({
    profile: new DataAccessExportProfileRepository(snapshotDb, snapshotOptions),
    workouts: new DataAccessExportWorkoutsRepository(
      snapshotDb,
      snapshotOptions,
    ),
    nutrition: new DataAccessExportNutritionRepository(
      snapshotDb,
      snapshotOptions,
    ),
    progress: new DataAccessExportProgressRepository(
      snapshotDb,
      snapshotOptions,
    ),
    health: new DataAccessExportHealthRepository(snapshotDb, snapshotOptions),
    labs: new DataAccessExportLabsRepository(snapshotDb, snapshotOptions),
    coach: new DataAccessExportCoachRepository(snapshotDb, snapshotOptions),
    knowledgeLearning: {
      loadForUser: (userId) => knowledgeLearningRecords.loadForUser(userId),
      listCurrentStatesForUser: async (userId) =>
        (
          await knowledgeLearningStateService.list({
            userId,
            limit: 500,
          })
        ).states,
    },
    social: new DataAccessExportSocialCompleteRepository(
      snapshotDb,
      snapshotOptions,
    ),
    trainerCollaboration: new DataAccessExportTrainerCollaborationRepository(
      snapshotDb,
      snapshotOptions,
    ),
  });
};

export const createPreparedDataAccessExportConvergenceRuntime = (input: {
  db: Database;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
  retentionMs?: number | undefined;
}): PreparedDataAccessExportConvergence =>
  createPreparedDataAccessExportConvergenceFromDependencies({
    artifactBuilder: createSharedSnapshotDataAccessExportArtifactBuilder({
      db: input.db,
      createProjectionLoaders: createDataAccessExportSnapshotProjectionLoaders,
    }),
    store: new DataAccessExportDeliveryRepository(input.db),
    storage: input.storage,
    ...(input.now ? { now: input.now } : {}),
    ...(input.retentionMs !== undefined
      ? { retentionMs: input.retentionMs }
      : {}),
  });
