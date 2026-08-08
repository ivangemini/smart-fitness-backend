import type { Database } from '../db/client.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import { DataAccessExportCoachRepository } from '../repositories/data-access-export-coach-repository.js';
import { DataAccessExportDeliveryRepository } from '../repositories/data-access-export-delivery-repository.js';
import { DataAccessExportHealthRepository } from '../repositories/data-access-export-health-repository.js';
import { DataAccessExportNutritionRepository } from '../repositories/data-access-export-nutrition-repository.js';
import { DataAccessExportProfileRepository } from '../repositories/data-access-export-profile-repository.js';
import { DataAccessExportProgressRepository } from '../repositories/data-access-export-progress-repository.js';
import { DataAccessExportRequestRepository } from '../repositories/data-access-export-request-repository.js';
import { DataAccessExportSocialCompleteRepository } from '../repositories/data-access-export-social-complete-repository.js';
import { DataAccessExportWorkoutsRepository } from '../repositories/data-access-export-workouts-repository.js';
import type { DataAccessExportProjectionLoaders } from './data-access-export-assembly.js';
import type { DataAccessExportCommittedRequestReader } from './data-access-export-committed-artifact.js';
import { projectDataAccessExportCoach } from './data-access-export-coach-projection.js';
import { projectDataAccessExportHealth } from './data-access-export-health-projection.js';
import { projectDataAccessExportNutrition } from './data-access-export-nutrition-projection.js';
import type { PreparedDataAccessExportConvergence } from './data-access-export-prepare-convergence.js';
import { projectDataAccessExportProfile } from './data-access-export-profile-projection.js';
import { projectDataAccessExportProgress } from './data-access-export-progress-projection.js';
import { projectDataAccessExportSocial } from './data-access-export-social-complete-projection.js';
import {
  convergeCommittedDataAccessExportStorage,
  type DataAccessExportConvergenceStore,
} from './data-access-export-storage-convergence.js';
import { projectDataAccessExportWorkouts } from './data-access-export-workouts-projection.js';

export type DataAccessExportProjectionSources = {
  profile: Pick<DataAccessExportProfileRepository, 'loadForUser'>;
  workouts: Pick<DataAccessExportWorkoutsRepository, 'loadForUser'>;
  nutrition: Pick<DataAccessExportNutritionRepository, 'loadForUser'>;
  progress: Pick<DataAccessExportProgressRepository, 'loadForUser'>;
  health: Pick<DataAccessExportHealthRepository, 'loadForUser'>;
  coach: Pick<DataAccessExportCoachRepository, 'loadForUser'>;
  social: Pick<DataAccessExportSocialCompleteRepository, 'loadForUser'>;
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
  coach_reviews_proposals_and_run_history: async ({ userId }) =>
    projectDataAccessExportCoach(
      requireOwnedRecords(await sources.coach.loadForUser(userId)),
    ),
  social_relationships_and_account_activity: async ({ userId }) =>
    projectDataAccessExportSocial(
      requireOwnedRecords(await sources.social.loadForUser(userId)),
    ),
});

export type DataAccessExportGenerationRuntimeDependencies = {
  requests: DataAccessExportCommittedRequestReader;
  loaders: DataAccessExportProjectionLoaders;
  store: DataAccessExportConvergenceStore;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
  retentionMs?: number | undefined;
};

export const createPreparedDataAccessExportConvergenceFromDependencies =
  (
    dependencies: DataAccessExportGenerationRuntimeDependencies,
  ): PreparedDataAccessExportConvergence =>
  async ({ userId, requestReference }) => {
    const result = await convergeCommittedDataAccessExportStorage({
      authenticatedUserId: userId,
      requestReference,
      requests: dependencies.requests,
      loaders: dependencies.loaders,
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

export const createPreparedDataAccessExportConvergenceRuntime = (input: {
  db: Database;
  storage: PrivateObjectStorageProvider;
  now?: () => Date;
  retentionMs?: number | undefined;
}): PreparedDataAccessExportConvergence => {
  const sources: DataAccessExportProjectionSources = {
    profile: new DataAccessExportProfileRepository(input.db),
    workouts: new DataAccessExportWorkoutsRepository(input.db),
    nutrition: new DataAccessExportNutritionRepository(input.db),
    progress: new DataAccessExportProgressRepository(input.db),
    health: new DataAccessExportHealthRepository(input.db),
    coach: new DataAccessExportCoachRepository(input.db),
    social: new DataAccessExportSocialCompleteRepository(input.db),
  };

  return createPreparedDataAccessExportConvergenceFromDependencies({
    requests: new DataAccessExportRequestRepository(input.db),
    loaders: createDataAccessExportProjectionLoaders(sources),
    store: new DataAccessExportDeliveryRepository(input.db),
    storage: input.storage,
    ...(input.now ? { now: input.now } : {}),
    ...(input.retentionMs !== undefined
      ? { retentionMs: input.retentionMs }
      : {}),
  });
};
