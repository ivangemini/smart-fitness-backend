import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import type { ContentModerationProvider } from '../../modules/content-moderation/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { SocialGraphServiceError } from '../../services/social-graph/index.js';
import {
  createSocialWorkoutPostService,
  SocialWorkoutPostMediaError,
  SocialWorkoutPostServiceError,
} from '../../services/social-workout-post/index.js';
import {
  buildContentModerationOptions,
  mapContentModerationError,
} from './content-moderation.js';
import { registerSocialWorkoutCommentRoutes } from './workout-comment-routes.js';
import { registerSocialWorkoutReactionRoutes } from './workout-reaction-routes.js';
import {
  createSocialWorkoutPostBodySchema,
  socialWorkoutPostListParamsSchema,
  socialWorkoutPostListQuerySchema,
  socialWorkoutPostParamsSchema,
} from './workout-post-schemas.js';
import { createSocialWriteRateLimitPreHandler } from './write-rate-limit.js';

type RequestWithDb = { db: Database };
type AppWithConfig = FastifyInstance & { config: AppConfig };

export type SocialWorkoutPostRouteOptions = {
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

const rethrowWorkoutPostError = (error: unknown): never => {
  const moderationError = mapContentModerationError(error);
  if (moderationError) throw moderationError;
  if (error instanceof SocialWorkoutPostMediaError) {
    if (error.code === 'SOCIAL_WORKOUT_POST_MEDIA_NOT_FOUND') {
      throw new AppError(
        404,
        error.code,
        'Managed workout post image was not found',
      );
    }
    throw new AppError(
      409,
      error.code,
      'Managed workout post image is not attachable',
    );
  }
  if (error instanceof SocialWorkoutPostServiceError) {
    if (error.code === 'SOCIAL_PROFILE_REQUIRED') {
      throw new AppError(409, error.code, 'Social profile is required');
    }
    if (
      error.code === 'SOCIAL_WORKOUT_SOURCE_NOT_FOUND' ||
      error.code === 'SOCIAL_WORKOUT_POST_NOT_FOUND'
    ) {
      throw new AppError(404, error.code, 'Social workout post was not found');
    }
    if (error.code === 'SOCIAL_WORKOUT_POST_IDEMPOTENCY_KEY_REUSE') {
      throw new AppError(409, error.code, 'Post idempotency key was reused');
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

const toListInput = (query: {
  limit: number;
  cursor?: string | undefined;
}) => ({
  limit: query.limit,
  ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
});

export const registerSocialWorkoutPostRoutes = (
  app: FastifyInstance,
  options: SocialWorkoutPostRouteOptions = {},
): void => {
  const moderationOptions = buildContentModerationOptions(
    (app as AppWithConfig).config,
    options.contentModerationProvider,
  );

  app.post(
    '/v1/social/workout-posts',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('workout_post_create'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const body = createSocialWorkoutPostBodySchema.parse(request.body);
      try {
        const post = await createSocialWorkoutPostService(
          getDb(request.server),
          { contentModeration: moderationOptions },
        ).create(userId, {
          sourceWorkoutSessionId: body.sourceWorkoutSessionId,
          idempotencyKey: body.idempotencyKey,
          share: body.share,
          ...(body.caption !== undefined ? { caption: body.caption } : {}),
          ...(body.image !== undefined ? { image: body.image } : {}),
        });
        return { post };
      } catch (error) {
        return rethrowWorkoutPostError(error);
      }
    },
  );

  app.get('/v1/social/feed', { preHandler: requireAuth }, async (request) => {
    const userId = requireUserId(request);
    const query = socialWorkoutPostListQuerySchema.parse(request.query);
    try {
      return await createSocialWorkoutPostService(
        getDb(request.server),
      ).listFollowingFeed(userId, toListInput(query));
    } catch (error) {
      return rethrowWorkoutPostError(error);
    }
  });

  app.get(
    '/v1/social/workout-posts/:postId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialWorkoutPostParamsSchema.parse(request.params);
      try {
        const post = await createSocialWorkoutPostService(
          getDb(request.server),
        ).get(userId, params.postId);
        return { post };
      } catch (error) {
        return rethrowWorkoutPostError(error);
      }
    },
  );

  app.delete(
    '/v1/social/workout-posts/:postId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialWorkoutPostParamsSchema.parse(request.params);
      try {
        await createSocialWorkoutPostService(getDb(request.server)).deleteOwn(
          userId,
          params.postId,
        );
        return { success: true };
      } catch (error) {
        return rethrowWorkoutPostError(error);
      }
    },
  );

  app.get(
    '/v1/social/profiles/:username/workout-posts',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialWorkoutPostListParamsSchema.parse(request.params);
      const query = socialWorkoutPostListQuerySchema.parse(request.query);
      try {
        return await createSocialWorkoutPostService(
          getDb(request.server),
        ).listByUsername(userId, params.username, toListInput(query));
      } catch (error) {
        return rethrowWorkoutPostError(error);
      }
    },
  );

  registerSocialWorkoutReactionRoutes(app);
  registerSocialWorkoutCommentRoutes(app, {
    ...(options.contentModerationProvider
      ? { contentModerationProvider: options.contentModerationProvider }
      : {}),
  });
};
