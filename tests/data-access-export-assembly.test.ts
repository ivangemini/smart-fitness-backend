import { describe, expect, it, vi } from 'vitest';

import {
  DATA_ACCESS_EXPORT_ASSEMBLY_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS,
  assembleDataAccessExport,
  type DataAccessExportProjectionLoaders,
} from '../src/privacy/data-access-export-assembly.js';
import { DATA_ACCESS_EXPORT_TABLE_POLICIES } from '../src/privacy/data-access-export-preparation.js';

const profileProjection = {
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
} as const;

const workoutsProjection = {
  schemaVersion: 1,
  surfaceId: 'workouts_programs_and_exercises',
  workoutTemplates: [],
  workoutSessions: [],
  trainingPrograms: [],
  customExercises: [],
} as const;

const nutritionProjection = {
  schemaVersion: 1,
  surfaceId: 'nutrition_and_meal_data',
  foodEntries: [],
  mealTemplates: [],
  nutritionTargets: [],
  libraryItems: [],
} as const;

const progressProjection = {
  schemaVersion: 1,
  surfaceId: 'progress_measurements_and_weight',
  weightHistory: [],
  bodyMeasurements: [],
} as const;

const healthProjection = {
  schemaVersion: 1,
  surfaceId: 'limitations_recovery_and_safety_context',
  limitations: [],
  recoveryCheckIns: [],
} as const;

const labsProjection = {
  schemaVersion: 1,
  surfaceId: 'laboratory_results_and_documents',
  documents: [],
  extractedResults: [],
  confirmedResults: [],
} as const;

const coachProjection = {
  schemaVersion: 1,
  surfaceId: 'coach_reviews_proposals_and_run_history',
  runs: [],
} as const;

const socialProjection = {
  schemaVersion: 2,
  surfaceId: 'social_relationships_and_account_activity',
  profile: null,
  authoredPosts: [],
  authoredStories: [],
  storyViews: [],
  authoredStoryLikes: [],
  authoredStoryReactions: [],
  storyCloseFriends: [],
  authoredStoryReplies: [],
  storyHighlights: [],
  storyHighlightItems: [],
  storyPushPreference: null,
  outgoingFollows: [],
  outgoingFollowRequests: [],
  outgoingBlocks: [],
  authoredReactions: [],
  authoredComments: [],
} as const;

const createLoaders = (): DataAccessExportProjectionLoaders => ({
  profile_and_account_metadata: vi.fn(async () => profileProjection),
  workouts_programs_and_exercises: vi.fn(async () => workoutsProjection),
  nutrition_and_meal_data: vi.fn(async () => nutritionProjection),
  progress_measurements_and_weight: vi.fn(async () => progressProjection),
  limitations_recovery_and_safety_context: vi.fn(async () => healthProjection),
  laboratory_results_and_documents: vi.fn(async () => labsProjection),
  coach_reviews_proposals_and_run_history: vi.fn(async () => coachProjection),
  social_relationships_and_account_activity: vi.fn(
    async () => socialProjection,
  ),
});

describe('data access export assembly boundary', () => {
  it('matches the candidate registry', () => {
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

  it('orders selected projections canonically', async () => {
    const loaders = createLoaders();
    const result = await assembleDataAccessExport({
      userId: ' owner-123 ',
      selectedSurfaceIds: [
        'social_relationships_and_account_activity',
        'laboratory_results_and_documents',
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
          'laboratory_results_and_documents',
          'social_relationships_and_account_activity',
        ],
        projections: [
          profileProjection,
          progressProjection,
          labsProjection,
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
    expect(loaders.laboratory_results_and_documents).toHaveBeenCalledWith({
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

  it('blocks notice-only surfaces before loading', async () => {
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

  it('preflights loader availability', async () => {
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

  it('returns no partial payload on loader failure', async () => {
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

  it('blocks projection contract mismatch', async () => {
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

  it('rejects invalid assembly requests', async () => {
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
