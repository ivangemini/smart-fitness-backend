import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../src/db/client.js';
import type { PrivateObjectStorageProvider } from '../src/modules/object-storage/index.js';
import { DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS } from '../src/privacy/data-access-export-assembly.js';
import {
  createDataAccessExportProjectionLoaders,
  createPreparedDataAccessExportConvergenceFromDependencies,
  createPreparedDataAccessExportConvergenceRuntime,
  type DataAccessExportProjectionSources,
} from '../src/privacy/data-access-export-generation-runtime.js';

const RECORDED_AT = new Date('2026-08-08T12:00:00.000Z');
const ARTICLE_ID = '11111111-1111-4111-8111-111111111111';
const ARTICLE_VERSION_ID = '22222222-2222-4222-8222-222222222222';
const LATEST_ARTICLE_VERSION_ID = '33333333-3333-4333-8333-333333333333';
const QUIZ_ITEM_ID = '44444444-4444-4444-8444-444444444444';

const createProjectionSources = (): DataAccessExportProjectionSources => ({
  profile: {
    loadForUser: vi.fn(async () => ({
      account: {
        email: 'owner@example.com',
        displayName: 'Owner',
        avatarUrl: null,
        createdAt: RECORDED_AT,
        updatedAt: RECORDED_AT,
      },
      devices: [],
      fitnessProfile: null,
    })),
  },
  workouts: {
    loadForUser: vi.fn(async () => ({
      workoutTemplates: [],
      workoutSessions: [],
      trainingPrograms: [],
      customExercises: [],
    })),
  },
  nutrition: {
    loadForUser: vi.fn(async () => ({
      foodEntries: [],
      mealTemplates: [],
      nutritionTargets: [],
      libraryItems: [],
    })),
  },
  progress: {
    loadForUser: vi.fn(async () => ({
      weights: [],
      bodyMeasurements: [],
    })),
  },
  health: {
    loadForUser: vi.fn(async () => ({
      limitations: [],
      recoveryCheckIns: [],
    })),
  },
  labs: {
    loadForUser: vi.fn(async () => ({
      documents: [],
      drafts: [],
      results: [],
      interpretationRuns: [],
    })),
  },
  coach: {
    loadForUser: vi.fn(async () => []),
  },
  knowledgeLearning: {
    loadForUser: vi.fn(async () => [
      {
        articleId: ARTICLE_ID,
        articleVersionId: ARTICLE_VERSION_ID,
        slug: 'protein-basics',
        locale: 'en',
        version: 1,
        readAt: RECORDED_AT,
        understoodAt: RECORDED_AT,
        understoodQuizItemIds: [QUIZ_ITEM_ID],
      },
    ]),
    listCurrentStatesForUser: vi.fn(async () => [
      {
        schemaVersion: 'knowledge-learning-state-v1',
        articleId: ARTICLE_ID,
        articleVersionId: ARTICLE_VERSION_ID,
        locale: 'en',
        version: 1,
        state: 'refresh_useful',
        evidenceState: 'understood',
        readAt: RECORDED_AT.toISOString(),
        understoodAt: RECORDED_AT.toISOString(),
        understoodQuizItemIds: [QUIZ_ITEM_ID],
        revision: 2,
        contentAvailable: false,
        latestArticleVersionId: LATEST_ARTICLE_VERSION_ID,
        latestVersion: 2,
        refreshReason: 'newer_published_version',
      },
    ]),
  },
  social: {
    loadForUser: vi.fn(async () => ({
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
    })),
  },
  trainerCollaboration: {
    loadForUser: vi.fn(async () => ({
      relationships: [],
      events: [],
      comments: [],
      proposals: [],
    })),
  },
});

const createStorage = (): PrivateObjectStorageProvider => ({
  createSignedPrivateUpload: vi.fn(),
  putPrivateObject: vi.fn(),
  headPrivateObject: vi.fn(),
  getPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn(),
});

const createConvergenceStore = (existing: unknown = null) => ({
  getOwnedArtifactByRequestReference: vi.fn(async () => existing as never),
  getOwnedArtifact: vi.fn(async () => null),
  createOrReplayArtifact: vi.fn(),
  markArtifactAvailable: vi.fn(async () => null),
});

const expectedProjectionSchemaVersion = (
  surfaceId: (typeof DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS)[number],
): 1 | 2 | 3 => {
  if (surfaceId === 'trainer_collaboration_relationships_and_scope_history') {
    return 3;
  }
  if (
    surfaceId === 'social_relationships_and_account_activity' ||
    surfaceId === 'knowledge_learning_state_and_completion_evidence'
  ) {
    return 2;
  }
  return 1;
};

describe('data-access export generation runtime composition', () => {
  it('builds all nine candidate projection loaders from owner-scoped sources', async () => {
    const sources = createProjectionSources();
    const loaders = createDataAccessExportProjectionLoaders(sources);

    expect(Object.keys(loaders)).toEqual(
      DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS,
    );

    for (const surfaceId of DATA_ACCESS_EXPORT_CANDIDATE_SURFACE_IDS) {
      const loader = loaders[surfaceId];
      expect(loader).toBeDefined();
      const projection = await loader?.({ userId: 'owner-123' });
      expect(projection?.surfaceId).toBe(surfaceId);
      expect(projection?.schemaVersion).toBe(
        expectedProjectionSchemaVersion(surfaceId),
      );
    }

    for (const source of Object.values(sources)) {
      expect(source.loadForUser).toHaveBeenCalledOnce();
      expect(source.loadForUser).toHaveBeenCalledWith('owner-123');
    }
    const knowledgeLearning = sources.knowledgeLearning;
    expect(knowledgeLearning).toBeDefined();
    expect(knowledgeLearning?.listCurrentStatesForUser).toHaveBeenCalledOnce();
    expect(knowledgeLearning?.listCurrentStatesForUser).toHaveBeenCalledWith(
      'owner-123',
    );
  });

  it('exports refresh_useful without relabeling retained exact-version evidence', async () => {
    const sources = createProjectionSources();
    const loaders = createDataAccessExportProjectionLoaders(sources);

    const projection =
      await loaders.knowledge_learning_state_and_completion_evidence?.({
        userId: 'owner-123',
      });

    expect(projection).toEqual({
      schemaVersion: 2,
      surfaceId: 'knowledge_learning_state_and_completion_evidence',
      states: [
        {
          articleId: ARTICLE_ID,
          articleVersionId: ARTICLE_VERSION_ID,
          slug: 'protein-basics',
          locale: 'en',
          version: 1,
          state: 'refresh_useful',
          evidenceState: 'understood',
          readAt: RECORDED_AT.toISOString(),
          understoodAt: RECORDED_AT.toISOString(),
          understoodQuizItemIds: [QUIZ_ITEM_ID],
          contentAvailable: false,
          latestArticleVersionId: LATEST_ARTICLE_VERSION_ID,
          latestVersion: 2,
          refreshReason: 'newer_published_version',
        },
      ],
    });
  });

  it('fails a loader when the ownership-safe source cannot resolve the owner', async () => {
    const sources = createProjectionSources();
    sources.profile.loadForUser = vi.fn(async () => null);
    const loaders = createDataAccessExportProjectionLoaders(sources);

    await expect(
      loaders.profile_and_account_metadata?.({ userId: 'missing-owner' }),
    ).rejects.toThrow(/owner source is unavailable/u);
  });

  it('sanitizes internal convergence failure codes at the prepare boundary', async () => {
    const storage = createStorage();
    const converge = createPreparedDataAccessExportConvergenceFromDependencies({
      requests: {
        getOwnedByRequestReference: vi.fn(async () => null),
      },
      loaders: {},
      store: {
        getOwnedArtifactByRequestReference: vi.fn(async () => {
          throw new Error('database unavailable');
        }),
        getOwnedArtifact: vi.fn(async () => null),
        createOrReplayArtifact: vi.fn(),
        markArtifactAvailable: vi.fn(async () => null),
      },
      storage,
    });

    const result = await converge({
      userId: 'owner-123',
      requestReference: 'request-123',
    });

    expect(result).toEqual({ status: 'blocked', retryable: true });
    expect(result).not.toHaveProperty('code');
    expect(storage.putPrivateObject).not.toHaveBeenCalled();
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('routes dependency composition through an injected committed-artifact builder', async () => {
    const artifactBuilder = vi.fn(async () => ({
      status: 'blocked' as const,
      code: 'committed_request_unavailable' as const,
    }));
    const storage = createStorage();
    const converge = createPreparedDataAccessExportConvergenceFromDependencies({
      artifactBuilder,
      store: createConvergenceStore(),
      storage,
    });

    const result = await converge({
      userId: '  owner-123  ',
      requestReference: '  request-123  ',
    });

    expect(artifactBuilder).toHaveBeenCalledOnce();
    expect(artifactBuilder).toHaveBeenCalledWith({
      authenticatedUserId: 'owner-123',
      requestReference: 'request-123',
    });
    expect(result).toEqual({ status: 'blocked', retryable: true });
    expect(storage.putPrivateObject).not.toHaveBeenCalled();
    expect(storage.deletePrivateObject).not.toHaveBeenCalled();
  });

  it('constructs the real repository-backed runtime without registering or executing it', () => {
    const runtime = createPreparedDataAccessExportConvergenceRuntime({
      db: {} as Database,
      storage: createStorage(),
    });

    expect(runtime).toBeTypeOf('function');
  });
});
