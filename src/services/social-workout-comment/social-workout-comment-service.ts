import type { Database } from '../../db/client.js';
import {
  assertModerationAllowed,
  assertModerationHash,
  ContentModerationError,
  ContentModerationOrchestrator,
  type ContentModerationOrchestratorOptions,
} from '../../modules/content-moderation/index.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
  type SocialWorkoutCommentListRow,
} from '../../repositories/index.js';
import type { SocialProfileRow } from '../../schema/social-profiles.js';
import type { SocialWorkoutCommentRow } from '../../schema/social-workout-comments.js';
import { createWorkoutCommentNotification } from '../social-notification/index.js';
import {
  toSocialProfileDto,
  type SocialProfileDto,
} from '../social-profile/social-profile-service.js';
import { createSocialWorkoutPostService } from '../social-workout-post/index.js';

export type SocialWorkoutCommentDto = {
  schemaVersion: 1;
  id: string;
  author: SocialProfileDto;
  body: string;
  createdAt: string;
};

export type SocialWorkoutCommentPageDto = {
  schemaVersion: 1;
  items: SocialWorkoutCommentDto[];
  nextCursor: string | null;
};

export type SocialWorkoutCommentServiceErrorCode =
  | 'SOCIAL_PROFILE_REQUIRED'
  | 'SOCIAL_WORKOUT_COMMENT_NOT_FOUND'
  | 'SOCIAL_WORKOUT_COMMENT_INVALID_CURSOR'
  | 'SOCIAL_WORKOUT_COMMENT_IDEMPOTENCY_KEY_REUSE';

export class SocialWorkoutCommentServiceError extends Error {
  constructor(readonly code: SocialWorkoutCommentServiceErrorCode) {
    super(code);
    this.name = 'SocialWorkoutCommentServiceError';
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const encodeCursor = (row: SocialWorkoutCommentRow): string =>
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
    if (
      typeof parsed.createdAt !== 'string' ||
      typeof parsed.id !== 'string' ||
      !UUID_PATTERN.test(parsed.id)
    ) {
      throw new Error('invalid cursor');
    }
    const createdAt = new Date(parsed.createdAt);
    if (Number.isNaN(createdAt.getTime())) throw new Error('invalid cursor');
    return { createdAt, id: parsed.id };
  } catch {
    throw new SocialWorkoutCommentServiceError(
      'SOCIAL_WORKOUT_COMMENT_INVALID_CURSOR',
    );
  }
};

const requireProfile = async (
  repositories: RepositoryLayer,
  userId: string,
): Promise<SocialProfileRow> => {
  const profile = await repositories.socialProfiles.getByUserId(userId);
  if (!profile) {
    throw new SocialWorkoutCommentServiceError('SOCIAL_PROFILE_REQUIRED');
  }
  return profile;
};

const toDto = (
  row: SocialWorkoutCommentRow,
  author: SocialProfileRow,
): SocialWorkoutCommentDto => ({
  schemaVersion: 1,
  id: row.id,
  author: toSocialProfileDto(author),
  body: row.body,
  createdAt: row.createdAt.toISOString(),
});

const toPage = (
  rows: SocialWorkoutCommentListRow[],
  limit: number,
): SocialWorkoutCommentPageDto => {
  const hasMore = rows.length > limit;
  const pageRows = rows.slice(0, limit);
  return {
    schemaVersion: 1,
    items: pageRows.map(({ comment, author }) => toDto(comment, author)),
    nextCursor:
      hasMore && pageRows.length > 0
        ? encodeCursor(pageRows[pageRows.length - 1]!.comment)
        : null,
  };
};

export type SocialWorkoutCommentService = {
  create(
    userId: string,
    postId: string,
    input: { body: string; idempotencyKey: string },
  ): Promise<SocialWorkoutCommentDto>;
  list(
    viewerUserId: string,
    postId: string,
    input: { limit: number; cursor?: string },
  ): Promise<SocialWorkoutCommentPageDto>;
  delete(
    userId: string,
    postId: string,
    commentId: string,
  ): Promise<void>;
};

export type SocialWorkoutCommentServiceOptions = {
  contentModeration?: ContentModerationOrchestratorOptions;
};

export const createSocialWorkoutCommentService = (
  db: Database,
  options: SocialWorkoutCommentServiceOptions = {},
): SocialWorkoutCommentService => {
  const repositories = createRepositoryLayer(db);
  const posts = createSocialWorkoutPostService(db);
  const moderation = options.contentModeration
    ? new ContentModerationOrchestrator(db, options.contentModeration)
    : undefined;

  return {
    async create(userId, postId, input) {
      await posts.get(userId, postId);
      const post = await repositories.socialWorkoutPosts.getById(postId);
      if (!post) throw new Error('Readable social workout post disappeared');
      let body = input.body.trim();

      const replay =
        await repositories.socialWorkoutComments.getByIdempotencyKey(
          userId,
          input.idempotencyKey,
        );
      if (replay && (replay.postId !== postId || replay.body !== body)) {
        throw new SocialWorkoutCommentServiceError(
          'SOCIAL_WORKOUT_COMMENT_IDEMPOTENCY_KEY_REUSE',
        );
      }

      await requireProfile(repositories, userId);
      if (!replay && moderation) {
        try {
          const moderated = await moderation.moderateText({
            userId,
            surface: 'workout_comment',
            submissionKey: `comment:${input.idempotencyKey}`,
            text: body,
          });
          assertModerationAllowed(moderated.outcome);
          assertModerationHash(
            'workout_comment',
            moderated.normalizedText,
            moderated.outcome.contentHash,
          );
          body = moderated.normalizedText;
        } catch (error) {
          if (
            error instanceof ContentModerationError &&
            error.code === 'SOCIAL_CONTENT_MODERATION_IDEMPOTENCY_KEY_REUSE'
          ) {
            throw new SocialWorkoutCommentServiceError(
              'SOCIAL_WORKOUT_COMMENT_IDEMPOTENCY_KEY_REUSE',
            );
          }
          throw error;
        }
      }

      return repositories.runInTransaction(async (tx) => {
        const profile = await requireProfile(tx, userId);
        const notify = (row: SocialWorkoutCommentRow) =>
          createWorkoutCommentNotification(
            tx,
            userId,
            postId,
            post.userId,
            row.id,
          );
        const existing = await tx.socialWorkoutComments.getByIdempotencyKey(
          userId,
          input.idempotencyKey,
        );
        if (existing) {
          if (existing.postId !== postId || existing.body !== body) {
            throw new SocialWorkoutCommentServiceError(
              'SOCIAL_WORKOUT_COMMENT_IDEMPOTENCY_KEY_REUSE',
            );
          }
          await notify(existing);
          return toDto(existing, profile);
        }

        const row = await tx.socialWorkoutComments.create({
          postId,
          userId,
          body,
          idempotencyKey: input.idempotencyKey,
        });
        if (row.postId !== postId || row.body !== body) {
          throw new SocialWorkoutCommentServiceError(
            'SOCIAL_WORKOUT_COMMENT_IDEMPOTENCY_KEY_REUSE',
          );
        }
        await notify(row);
        return toDto(row, profile);
      });
    },

    async list(viewerUserId, postId, input) {
      await posts.get(viewerUserId, postId);
      const rows = await repositories.socialWorkoutComments.listByPostId(
        postId,
        viewerUserId,
        input.limit + 1,
        decodeCursor(input.cursor),
      );
      return toPage(rows, input.limit);
    },

    async delete(userId, postId, commentId) {
      await posts.get(userId, postId);
      const target = await repositories.socialWorkoutComments.getDeleteTarget(
        postId,
        commentId,
      );
      if (
        !target ||
        (target.commentUserId !== userId && target.postUserId !== userId)
      ) {
        throw new SocialWorkoutCommentServiceError(
          'SOCIAL_WORKOUT_COMMENT_NOT_FOUND',
        );
      }
      const deleted = await repositories.socialWorkoutComments.deleteById(
        postId,
        commentId,
      );
      if (!deleted) {
        throw new SocialWorkoutCommentServiceError(
          'SOCIAL_WORKOUT_COMMENT_NOT_FOUND',
        );
      }
    },
  };
};
