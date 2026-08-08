import { describe, expect, it, vi } from 'vitest';

import {
  DATA_ACCESS_EXPORT_ASSEMBLY_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS,
  assembleDataAccessExport,
  type DataAccessExportProjectionLoaders,
} from '../src/privacy/data-access-export-assembly.js';
import { DATA_ACCESS_EXPORT_TABLE_POLICIES } from '../src/privacy/data-access-export-preparation.js';
import type { DataAccessExportCoachProjection } from '../src/privacy/data-access-export-coach-projection.js';
import type { DataAccessExportHealthProjection } from '../src/privacy/data-access-export-health-projection.js';
import type { DataAccessExportNutritionProjection } from '../src/privacy/data-access-export-nutrition-projection.js';
import type { DataAccessExportProfileProjection } from '../src/privacy/data-access-export-profile-projection.js';
import type { DataAccessExportProgressProjection } from '../src/privacy/data-access-export-progress-projection.js';
import type { DataAccessExportSocialCompleteProjection } from '../src/privacy/data-access-export-social-complete-projection.js';
import type { DataAccessExportWorkoutsProjection } from '../src/privacy/data-access-export-workouts-projection.js';

const profileProjection: DataAccessExportProfileProjection = {
  schemaVersion: 1,
  surfaceId: 'profile_and_account_metadata',
  account: {
    email: 'owner@example.test',
    displayName: 'Owner',
    avatarUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  devices: [],
  fitnessProfile: null,
};

const workoutsProjection: DataAccessExportWorkoutsProjection = {
  schemaVersion: 1,
  surfaceId: 'workouts_programs_and_exercises',
  workoutTemplates: [],
  workoutSessions: [],
  trainingPrograms: [],
  customExercises: [],
};

const nutritionProjection: DataAccessExportNutritionProjection = {
  schemaVersion: 1,
  surfaceId: 'nutrition_and_meal_data',
  foodEntries: [],
  mealTemplates: [],
  nutritionTargets: [],
  libraryItems: [],
};

const progressProjection: DataAccessExportProgressProjection = {
  schemaVersion: 1,
  surfaceId: 'progress_measurements_and_weight',
  weightHistory: [],
  bodyMeasurements: [],
};

const healthProjection: DataAccessExportHealthProjection = {
  schemaVersion: 1,
  surfaceId: 'limitations_recovery_and_safety_context',
  limitations: [],
  recoveryCheckIns: [],
};

const coachProjection: DataAccessExportCoachProjection = {
  schemaVersion: 1,
  surfaceId: 'coach_reviews_proposals_and_run_history',
  runs: [],
};

const socialProjection: DataAccessExportSocialCompleteProjection = {
  schemaVersion: 1,
  surfaceId: 'social_relationships_and_account_activity',
  profile: null,
  authoredPosts: [],
  outgoingFollows: [],
  outgoingFollowRequests: [],
  outgoingBlocks: [],
  authoredReactions: [],
  authoredComments: [],
};

const createLoaders = (): DataAccessExportProjectionLoaders => ({
  profile_and_account_metadata: vi.fn(async () => profileProjection),
  workouts_programs_and_exercises: vi.fn(async () => workoutsProjection),
  nutrition_and_meal_data: vi.fn(async () => nutritionProjection),
  progress_measurements_and_weight: vi.fn(async () => progressProjection),
  limitations_recovery_and_safety_context: vi.fn(async () => healthProjection),
  coach_reviews_proposals_and_run_history: vi.fn(async () => coachProjection),
  social_relationships_and_account_activity: vi.fn(async () => socialProjection),
});

describe('data access export assembly boundary', () => {
  it('matches the complete candidate-export registry surface set', () => {
    const candidateSurfaceIds = [
      ...new Set(
        DATA_ACCESS_EXPORT_TABLE_POLICIES.flatMap((policy) =>
          policy.disposition === 'candidate_export' && policy.surfaceId
            ? [policy.surfaceId]
            : [],
        ),
      ),
    ];

    expect(new Set(DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS)).toEqual(
      new Set(candidateSurfaceIds),
    );
  });

  it('assembles only selected projections in deterministic canonical order', async () => {
    const loaders = createLoaders();
    const result = await assembleDataAccessExport({
      userId: ' owner-123 ',
      selectedSurfaceIds: [
        'social_relationships_and_account_activity',
        'profile_and_account_metadata',
        'progress_measurements_and_weight',
      ],
      loaders,
    });

    expect(result).toEqual({
      status: 'assembled',
      assembly: {
        schemaVersion: DATA_ACCESS_EXPORT_ASSEMBLY_SCHEMA_VERSION,
        format: 'json_v1',
        surfaceIds: [
          'profile_and_account_metadata',
          'progress_measurements_and_weight',
          'social_relationships_and_account_activity',
        ],
        projections: [
          profileProjection,
          progressProjection,
          socialProjection,
        ],
      },
    });

    expect(loaders.profile_and_account_metadata).toHaveBeenCalledWith({
      userId: 'owner-123',
    });
    expect(loaders.progress_measurements_and_weight).toHaveBeenCalledWith({
      userId: 'owner-123',
    });
    expect(
      loaders.social_relationships_and_account_activity,
    ).toHaveBeenCalledWith({ userId: 'owner-123' });
    expect(loaders.workouts_programs_and_exercises).not.toHaveBeenCalled();
    expect(loaders.nutrition_and_meal_data).not.toHaveBeenCalled();
    expect(
      loaders.limitations_recovery_and_safety_context,
    ).not.toHaveBeenCalled();
    expect(
      loaders.coach_reviews_proposals_and_run_history,
    ).not.toHaveBeenCalled();

    expect(JSON.stringify(result)).not.toContain('owner-123');
  });

  it('rejects notice-only surfaces before invoking any projection loader', async () => {
    const loaders = createLoaders();
    const result = await assembleDataAccessExport({
      userId: 'owner-123',
      selectedSurfaceIds: [
        'profile_and_account_metadata',
        'managed_media_metadata',
      ],
      loaders,
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'surface_not_candidate_export',
      surfaceId: 'managed_media_metadata',
    });
    for (const loader of Object.values(loaders)) {
      expect(loader).not.toHaveBeenCalled();
    }
  });

  it('preflights loader availability before executing any projection', async () => {
    const profileLoader = vi.fn(async () => profileProjection);
    const result = await assembleDataAccessExport({
      userId: 'owner-123',
      selectedSurfaceIds: [
        'profile_and_account_metadata',
        'workouts_programs_and_exercises',
      ],
      loaders: {
        profile_and_account_metadata: profileLoader,
      },
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'projection_loader_unavailable',
      surfaceId: 'workouts_programs_and_exercises',
    });
    expect(profileLoader).not.toHaveBeenCalled();
  });

  it('returns no partial projection payload when a selected loader fails', async () => {
    const profileLoader = vi.fn(async () => profileProjection);
    const workoutsLoader = vi.fn(async () => {
      throw new Error('repository internals must not escape');
    });

    const result = await assembleDataAccessExport({
      userId: 'owner-123',
      selectedSurfaceIds: [
        'profile_and_account_metadata',
        'workouts_programs_and_exercises',
      ],
      loaders: {
        profile_and_account_metadata: profileLoader,
        workouts_programs_and_exercises: workoutsLoader,
      },
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'projection_unavailable',
      surfaceId: 'workouts_programs_and_exercises',
    });
    expect(profileLoader).toHaveBeenCalledTimes(1);
    expect(workoutsLoader).toHaveBeenCalledTimes(1);
    expect(result).not.toHaveProperty('assembly');
    expect(JSON.stringify(result)).not.toContain('repository internals');
  });

  it('fails closed when a loader returns the wrong projection contract', async () => {
    const result = await assembleDataAccessExport({
      userId: 'owner-123',
      selectedSurfaceIds: ['profile_and_account_metadata'],
      loaders: {
        profile_and_account_metadata: vi.fn(
          async () =>
            ({
              ...profileProjection,
              surfaceId: 'progress_measurements_and_weight',
            }) as never,
        ),
      },
    });

    expect(result).toEqual({
      status: 'blocked',
      code: 'projection_contract_mismatch',
      surfaceId: 'profile_and_account_metadata',
    });
  });

  it('rejects empty, duplicate, and blank-owner assembly requests', async () => {
    const loaders = createLoaders();

    await expect(
      assembleDataAccessExport({
        userId: 'owner-123',
        selectedSurfaceIds: [],
        loaders,
      }),
    ).resolves.toEqual({ status: 'blocked', code: 'request_invalid' });

    await expect(
      assembleDataAccessExport({
        userId: 'owner-123',
        selectedSurfaceIds: [
          'profile_and_account_metadata',
          'profile_and_account_metadata',
        ],
        loaders,
      }),
    ).resolves.toEqual({ status: 'blocked', code: 'request_invalid' });

    await expect(
      assembleDataAccessExport({
        userId: '   ',
        selectedSurfaceIds: ['profile_and_account_metadata'],
        loaders,
      }),
    ).resolves.toEqual({ status: 'blocked', code: 'request_invalid' });
  });
});
