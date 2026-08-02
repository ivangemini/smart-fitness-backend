import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import type { ContentModerationProvider } from '../../modules/content-moderation/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { SocialGraphServiceError } from '../../services/social-graph/index.js';
import {
  createSocialWorkoutCommentService,
  SocialWorkoutCommentServiceError,
} from '../../services/social-workout-comment/index.js';
import { SocialWorkoutPostServiceError } from '../../services/social-workout-post/index.js';
import {
  buildContentModerationOptions,
  mapContentModerationError,
} from './content-moderation.js';
import {
  createSocialWorkoutCommentBodySchema,
  socialWorkoutCommentListQuerySchema,
  socialWorkoutCommentParamsSchema,
} from './workout-comment-schemas.js';
import { socialWorkoutPostParamsSchema } from './workout-post-schemas.js';
import { createSocialWriteRateLimitPreHandler } from './write-rate-limit.js';

type RequestWithDb = { db: Database };
type AppWithConfig = FastifyInstance & { config: AppConfig };

export type SocialWorkoutCommentRouteOptions = {
  contentModerationProvider?: ContentModerationProvider;
};

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const rethrowCommentError = (error: unknown): never => {
  const moderationError = mapContentModerationError(error);
  if (moderationError) throw moderationError;
  if (error instanceof SocialWorkoutCommentServiceError) {
    if (error.code === 'SOCIAL_PROFILE_REQUIRED') {
      throw new AppError(409, error.code, 'Social profile is required');
    }
    if (error.code === 'SOCIAL_WORKOUT_COMMENT_NOT_FOUND') {
      throw new AppError(
        404,
        error.code,
        'Social workout comment was not found',
      );
    }
    if (error.code === 'SOCIAL_WORKOUT_COMMENT_IDEMPOTENCY_KEY_REUSE') {
      throw new AppError(409, error.code, 'Comment idempotency key was reused');
    }
    throw new AppError(
      400,
      error.code,
      'Invalid social workout comment request',
    );
  }
  if (error instanceof SocialWorkoutPostServiceError) {
    if (error.code === 'SOCIAL_WORKOUT_POST_NOT_FOUND') {
      throw new AppError(404, error.code, 'Social workout post was not found');
    }
    throw new AppError(400, error.code, 'Invalid social workout post request');
  }
  if (error instanceof SocialGraphServiceError) {
    if (
      error.code === 'SOCIAL_PROFILE_PRIVATE' ||
      error.code === 'SOCIAL_RELATION_BLOCKED'
    ) {
      throw new AppError(
        403,
        error.code,
        'Social workout post is not available',
      );
    }
    throw new AppError(404, error.code, 'Social profile was not found');
  }
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialWorkoutCommentRoutes = (
  app: FastifyInstance,
  options: SocialWorkoutCommentRouteOptions = {},
): void => {
  const moderationOptions = buildContentModerationOptions(
    (app as AppWithConfig).config,
    options.contentModerationProvider,
  );

  app.get(
    '/v1/social/workout-posts/:postId/comments',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialWorkoutPostParamsSchema.parse(request.params);
      const query = socialWorkoutCommentListQuerySchema.parse(request.query);
      try {
        return await createSocialWorkoutCommentService(
          getDb(request.server),
        ).list(userId, params.postId, {
          limit: query.limit,
          ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
        });
      } catch (error) {
        return rethrowCommentError(error);
      }
    },
  );

  app.post(
    '/v1/social/workout-posts/:postId/comments',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('comment_create'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialWorkoutPostParamsSchema.parse(request.params);
      const body = createSocialWorkoutCommentBodySchema.parse(request.body);
      try {
        const comment = await createSocialWorkoutCommentService(
          getDb(request.server),
          { contentModeration: moderationOptions },
        ).create(userId, params.postId, body);
        return { comment };
      } catch (error) {
        return rethrowCommentError(error);
      }
    },
  );

  app.delete(
    '/v1/social/workout-posts/:postId/comments/:commentId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialWorkoutCommentParamsSchema.parse(request.params);
      try {
        await createSocialWorkoutCommentService(getDb(request.server)).delete(
          userId,
          params.postId,
          params.commentId,
        );
        return { success: true };
      } catch (error) {
        return rethrowCommentError(error);
      }
    },
  );
};
