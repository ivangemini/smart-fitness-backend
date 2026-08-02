import { isDeepStrictEqual } from 'node:util';

import type { Database } from '../../db/client.js';
import {
  assertModerationAllowed,
  assertModerationHash,
  ContentModerationError,
  ContentModerationOrchestrator,
  type ContentModerationOrchestratorOptions,
} from '../../modules/content-moderation/index.js';
import type { SocialMediaPublicDescriptor } from '../../modules/social-media/contracts.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
  type SocialWorkoutSource,
} from '../../repositories/index.js';
import type { SocialProfileRow } from '../../schema/social-profiles.js';
import type {
  SocialWorkoutPostRow,
  SocialWorkoutPostSnapshotV1,
} from '../../schema/social-workout-posts.js';
import {
  assertSocialRelationshipIsNotBlocked,
  SocialGraphServiceError,
} from '../social-graph/social-graph-model.js';
import {
  toSocialProfileDto,
  type SocialProfileDto,
} from '../social-profile/social-profile-service.js';
import {
  deleteAttachedWorkoutPostMedia,
  getPostMediaDescriptor,
  loadApprovedWorkoutPostMedia,
  requireAttachableWorkoutPostMedia,
  type SocialWorkoutPostMediaInput,
} from './social-workout-post-media.js';

export type SocialWorkoutShareControls = {
  title: boolean;
  duration: boolean;
  exercises: boolean;
  sets: boolean;
  load: boolean;
  repetitions: boolean;
  rpe: boolean;
  volume: boolean;
};

export type CreateSocialWorkoutPostInput = {
  sourceWorkoutSessionId: string;
  caption?: string | null;
  idempotencyKey: string;
  share: SocialWorkoutShareControls;
  image?: SocialWorkoutPostMediaInput;
};

export type SocialWorkoutPostDto = {
  schemaVersion: 2;
  id: string;
  author: SocialProfileDto;
  caption: string | null;
  workout: SocialWorkoutPostSnapshotV1;
  image: SocialMediaPublicDescriptor | null;
  createdAt: string;
};

export type SocialWorkoutPostPageDto = {
  items: SocialWorkoutPostDto[];
  nextCursor: string | null;
};

export type SocialWorkoutPostServiceErrorCode =
  | 'SOCIAL_PROFILE_REQUIRED'
  | 'SOCIAL_WORKOUT_SOURCE_NOT_FOUND'
  | 'SOCIAL_WORKOUT_SOURCE_NOT_COMPLETED'
  | 'SOCIAL_WORKOUT_SOURCE_TOO_LARGE'
  | 'SOCIAL_WORKOUT_POST_EMPTY'
  | 'SOCIAL_WORKOUT_POST_NOT_FOUND'
  | 'SOCIAL_WORKOUT_POST_INVALID_CURSOR'
  | 'SOCIAL_WORKOUT_POST_IDEMPOTENCY_KEY_REUSE';

export class SocialWorkoutPostServiceError extends Error {
  constructor(readonly code: SocialWorkoutPostServiceErrorCode) {
    super(code);
    this.name = 'SocialWorkoutPostServiceError';
  }
}

const normalizeCaption = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  const caption = value.trim();
  return caption || null;
};

const readTitle = (source: SocialWorkoutSource): string | undefined => {
  const data = source.session.sessionData;
  const candidates = [data?.workoutTitle, data?.title, data?.name];
  const title = candidates.find(
    (value): value is string =>
      typeof value === 'string' && value.trim().length > 0,
  );
  return title?.trim().slice(0, 120);
};

const buildSnapshot = (
  source: SocialWorkoutSource,
  share: SocialWorkoutShareControls,
): SocialWorkoutPostSnapshotV1 => {
  if (source.sets.length > 1000) {
    throw new SocialWorkoutPostServiceError('SOCIAL_WORKOUT_SOURCE_TOO_LARGE');
  }

  const snapshot: SocialWorkoutPostSnapshotV1 = { schemaVersion: 1 };
  if (share.title) {
    const title = readTitle(source);
    if (title) snapshot.title = title;
  }
  if (
    share.duration &&
    source.session.durationMinutes !== null &&
    source.session.durationMinutes >= 0
  ) {
    snapshot.durationMinutes = source.session.durationMinutes;
  }

  const completedSets = source.sets.filter((set) => set.completed);
  if (share.exercises) {
    const exercises = new Map<
      string,
      { name: string; sets: Array<Record<string, number>> }
    >();
    for (const set of completedSets) {
      const exercise = exercises.get(set.exerciseId) ?? {
        name: set.exerciseName.slice(0, 200),
        sets: [],
      };
      if (share.sets) {
        const publicSet: Record<string, number> = {};
        if (share.load) publicSet.weight = set.weight;
        if (share.repetitions) publicSet.reps = set.reps;
        if (share.rpe && set.actualRpe !== null) publicSet.rpe = set.actualRpe;
        exercise.sets.push(publicSet);
      }
      exercises.set(set.exerciseId, exercise);
    }
    if (exercises.size > 100) {
      throw new SocialWorkoutPostServiceError('SOCIAL_WORKOUT_SOURCE_TOO_LARGE');
    }
    snapshot.exercises = [...exercises.values()].map((exercise) => ({
      name: exercise.name,
      ...(share.sets ? { sets: exercise.sets } : {}),
    }));
  }

  if (share.volume) {
    snapshot.totalVolume = completedSets.reduce(
      (total, set) => total + set.weight * set.reps,
      0,
    );
  }
  return snapshot;
};

const hasWorkoutContent = (snapshot: SocialWorkoutPostSnapshotV1): boolean =>
  snapshot.title !== undefined ||
  snapshot.durationMinutes !== undefined ||
  snapshot.exercises !== undefined ||
  snapshot.totalVolume !== undefined;

const encodeCursor = (row: SocialWorkoutPostRow): string =>
  Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
    'utf8',
  ).toString('base64url');

const decodeCursor = (
  value: string | undefined,
): { createdAt: Date; id: string } | undefined => {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    ) as { createdAt?: unknown; id?: unknown };
    if (typeof parsed.createdAt !== 'string' || typeof parsed.id !== 'string') {
      throw new Error('invalid cursor');
    }
    const createdAt = new Date(parsed.createdAt);
    if (Number.isNaN(createdAt.getTime())) throw new Error('invalid cursor');
    return { createdAt, id: parsed.id };
  } catch {
    throw new SocialWorkoutPostServiceError(
      'SOCIAL_WORKOUT_POST_INVALID_CURSOR',
    );
  }
};

const requireProfile = async (
  repositories: RepositoryLayer,
  userId: string,
): Promise<SocialProfileRow> => {
  const profile = await repositories.socialProfiles.getByUserId(userId);
  if (!profile) {
    throw new SocialWorkoutPostServiceError('SOCIAL_PROFILE_REQUIRED');
  }
  return profile;
};

const assertViewerCanRead = async (
  repositories: RepositoryLayer,
  viewerUserId: string,
  author: SocialProfileRow,
): Promise<void> => {
  if (viewerUserId === author.userId) return;
  const relationship = await repositories.socialGraph.getRelationship(
    viewerUserId,
    author.userId,
  );
  assertSocialRelationshipIsNotBlocked(relationship);
  if (author.visibility === 'private' && !relationship.following) {
    throw new SocialGraphServiceError('SOCIAL_PROFILE_PRIVATE');
  }
};

const toDto = (
  row: SocialWorkoutPostRow,
  author: SocialProfileRow,
  image: SocialMediaPublicDescriptor | null,
): SocialWorkoutPostDto => ({
  schemaVersion: 2,
  id: row.id,
  author: toSocialProfileDto(author),
  caption: row.caption,
  workout: row.snapshot,
  image,
  createdAt: row.createdAt.toISOString(),
});

const toPage = (
  rows: SocialWorkoutPostRow[],
  limit: number,
  mapRow: (row: SocialWorkoutPostRow) => SocialWorkoutPostDto,
): SocialWorkoutPostPageDto => {
  const hasMore = rows.length > limit;
  const pageRows = rows.slice(0, limit);
  return {
    items: pageRows.map(mapRow),
    nextCursor:
      hasMore && pageRows.length > 0
        ? encodeCursor(pageRows[pageRows.length - 1]!)
        : null,
  };
};

const matchesSubmission = (
  row: SocialWorkoutPostRow,
  source: SocialWorkoutSource,
  caption: string | null,
  snapshot: SocialWorkoutPostSnapshotV1,
  mediaAssetId: string | null,
): boolean =>
  row.sourceWorkoutSessionId === source.session.id &&
  row.sourceWorkoutRevision === source.session.revision &&
  row.caption === caption &&
  row.mediaAssetId === mediaAssetId &&
  isDeepStrictEqual(row.snapshot, snapshot);

export type SocialWorkoutPostService = {
  create(
    userId: string,
    input: CreateSocialWorkoutPostInput,
  ): Promise<SocialWorkoutPostDto>;
  get(viewerUserId: string, postId: string): Promise<SocialWorkoutPostDto>;
  listByUsername(
    viewerUserId: string,
    username: string,
    input: { limit: number; cursor?: string },
  ): Promise<SocialWorkoutPostPageDto>;
  listFollowingFeed(
    viewerUserId: string,
    input: { limit: number; cursor?: string },
  ): Promise<SocialWorkoutPostPageDto>;
  deleteOwn(userId: string, postId: string): Promise<void>;
};

export type SocialWorkoutPostServiceOptions = {
  contentModeration?: ContentModerationOrchestratorOptions;
};

export const createSocialWorkoutPostService = (
  db: Database,
  options: SocialWorkoutPostServiceOptions = {},
): SocialWorkoutPostService => {
  const repositories = createRepositoryLayer(db);
  const moderation = options.contentModeration
    ? new ContentModerationOrchestrator(db, options.contentModeration)
    : undefined;

  return {
    async create(userId, input) {
      const profile = await requireProfile(repositories, userId);
      const source = await repositories.socialWorkoutPosts.loadOwnedSource(
        userId,
        input.sourceWorkoutSessionId,
      );
      if (!source) {
        throw new SocialWorkoutPostServiceError(
          'SOCIAL_WORKOUT_SOURCE_NOT_FOUND',
        );
      }
      if (source.session.status !== 'completed' || !source.session.endedAt) {
        throw new SocialWorkoutPostServiceError(
          'SOCIAL_WORKOUT_SOURCE_NOT_COMPLETED',
        );
      }

      let caption = normalizeCaption(input.caption);
      const snapshot = buildSnapshot(source, input.share);
      const mediaAssetId = input.image?.assetId ?? null;
      if (!caption && !hasWorkoutContent(snapshot) && !mediaAssetId) {
        throw new SocialWorkoutPostServiceError('SOCIAL_WORKOUT_POST_EMPTY');
      }

      const replay = await repositories.socialWorkoutPosts.getByIdempotencyKey(
        userId,
        input.idempotencyKey,
      );
      if (replay) {
        if (
          !matchesSubmission(
            replay,
            source,
            caption,
            snapshot,
            mediaAssetId,
          )
        ) {
          throw new SocialWorkoutPostServiceError(
            'SOCIAL_WORKOUT_POST_IDEMPOTENCY_KEY_REUSE',
          );
        }
        const descriptors = await loadApprovedWorkoutPostMedia(repositories, [
          replay,
        ]);
        return toDto(
          replay,
          profile,
          getPostMediaDescriptor(replay, descriptors),
        );
      }

      if (caption && moderation) {
        try {
          const moderated = await moderation.moderateText({
            userId,
            surface: 'workout_caption',
            submissionKey: `caption:${input.idempotencyKey}`,
            text: caption,
          });
          assertModerationAllowed(moderated.outcome);
          assertModerationHash(
            'workout_caption',
            moderated.normalizedText,
            moderated.outcome.contentHash,
          );
          caption = moderated.normalizedText;
        } catch (error) {
          if (
            error instanceof ContentModerationError &&
            error.code === 'SOCIAL_CONTENT_MODERATION_IDEMPOTENCY_KEY_REUSE'
          ) {
            throw new SocialWorkoutPostServiceError(
              'SOCIAL_WORKOUT_POST_IDEMPOTENCY_KEY_REUSE',
            );
          }
          throw error;
        }
      }

      const row = await repositories.runInTransaction(async (transaction) => {
        const concurrent =
          await transaction.socialWorkoutPosts.getByIdempotencyKey(
            userId,
            input.idempotencyKey,
          );
        if (concurrent) {
          if (
            !matchesSubmission(
              concurrent,
              source,
              caption,
              snapshot,
              mediaAssetId,
            )
          ) {
            throw new SocialWorkoutPostServiceError(
              'SOCIAL_WORKOUT_POST_IDEMPOTENCY_KEY_REUSE',
            );
          }
          return concurrent;
        }

        const media = input.image
          ? await requireAttachableWorkoutPostMedia(
              transaction,
              userId,
              input.image,
            )
          : null;
        const created = await transaction.socialWorkoutPosts.create({
          userId,
          sourceWorkoutSessionId: source.session.id,
          sourceWorkoutRevision: source.session.revision,
          snapshot,
          caption,
          mediaAssetId: media?.id ?? null,
          idempotencyKey: input.idempotencyKey,
        });
        if (
          !matchesSubmission(
            created,
            source,
            caption,
            snapshot,
            media?.id ?? null,
          )
        ) {
          throw new SocialWorkoutPostServiceError(
            'SOCIAL_WORKOUT_POST_IDEMPOTENCY_KEY_REUSE',
          );
        }
        return created;
      });
      const descriptors = await loadApprovedWorkoutPostMedia(repositories, [row]);
      return toDto(row, profile, getPostMediaDescriptor(row, descriptors));
    },

    async get(viewerUserId, postId) {
      const row = await repositories.socialWorkoutPosts.getById(postId);
      if (!row) {
        throw new SocialWorkoutPostServiceError('SOCIAL_WORKOUT_POST_NOT_FOUND');
      }
      const author = await requireProfile(repositories, row.userId);
      await assertViewerCanRead(repositories, viewerUserId, author);
      const descriptors = await loadApprovedWorkoutPostMedia(repositories, [row]);
      return toDto(row, author, getPostMediaDescriptor(row, descriptors));
    },

    async listByUsername(viewerUserId, username, input) {
      const author = await repositories.socialProfiles.getByUsername(username);
      if (!author) {
        throw new SocialWorkoutPostServiceError('SOCIAL_WORKOUT_POST_NOT_FOUND');
      }
      await assertViewerCanRead(repositories, viewerUserId, author);
      const rows = await repositories.socialWorkoutPosts.listByUserId(
        author.userId,
        input.limit + 1,
        decodeCursor(input.cursor),
      );
      const descriptors = await loadApprovedWorkoutPostMedia(repositories, rows);
      return toPage(rows, input.limit, (row) =>
        toDto(row, author, getPostMediaDescriptor(row, descriptors)),
      );
    },

    async listFollowingFeed(viewerUserId, input) {
      const rows = await repositories.socialWorkoutPosts.listFollowingFeed(
        viewerUserId,
        input.limit + 1,
        decodeCursor(input.cursor),
      );
      const descriptors = await loadApprovedWorkoutPostMedia(
        repositories,
        rows.map(({ post }) => post),
      );
      const hasMore = rows.length > input.limit;
      const pageRows = rows.slice(0, input.limit);
      return {
        items: pageRows.map(({ post, author }) =>
          toDto(post, author, getPostMediaDescriptor(post, descriptors)),
        ),
        nextCursor:
          hasMore && pageRows.length > 0
            ? encodeCursor(pageRows[pageRows.length - 1]!.post)
            : null,
      };
    },

    async deleteOwn(userId, postId) {
      await repositories.runInTransaction(async (transaction) => {
        const post = await transaction.socialWorkoutPosts.getOwnedById(
          postId,
          userId,
        );
        if (!post) {
          throw new SocialWorkoutPostServiceError(
            'SOCIAL_WORKOUT_POST_NOT_FOUND',
          );
        }
        const now = new Date();
        await deleteAttachedWorkoutPostMedia(transaction, post, now);
        const deleted = await transaction.socialWorkoutPosts.softDeleteOwned(
          postId,
          userId,
        );
        if (!deleted) {
          throw new SocialWorkoutPostServiceError(
            'SOCIAL_WORKOUT_POST_NOT_FOUND',
          );
        }
      });
    },
  };
};
