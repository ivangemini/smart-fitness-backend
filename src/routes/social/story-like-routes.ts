import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  createSocialStoryLikeService,
  SocialStoryLikeServiceError,
} from '../../services/social-story-like/index.js';
import { socialStoryParamsSchema } from './story-schemas.js';
import { createSocialWriteRateLimitPreHandler } from './write-rate-limit.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const rethrowStoryLikeError = (error: unknown): never => {
  if (error instanceof SocialStoryLikeServiceError) {
    if (error.code === 'SOCIAL_PROFILE_REQUIRED') {
      throw new AppError(409, error.code, 'Social profile is required');
    }
    if (error.code === 'SOCIAL_STORY_SELF_LIKE_NOT_ALLOWED') {
      throw new AppError(
        400,
        error.code,
        'A Story owner cannot Like their own Story',
      );
    }
    throw new AppError(404, error.code, 'Social Story was not found');
  }
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialStoryLikeRoutes = (app: FastifyInstance): void => {
  app.get(
    '/v1/social/stories/:storyId/like',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        return await createSocialStoryLikeService(
          getDb(request.server),
        ).getState(userId, params.storyId);
      } catch (error) {
        return rethrowStoryLikeError(error);
      }
    },
  );

  app.put(
    '/v1/social/stories/:storyId/like',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('reaction_toggle'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        return await createSocialStoryLikeService(getDb(request.server)).like(
          userId,
          params.storyId,
        );
      } catch (error) {
        return rethrowStoryLikeError(error);
      }
    },
  );

  app.delete(
    '/v1/social/stories/:storyId/like',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('reaction_toggle'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        return await createSocialStoryLikeService(getDb(request.server)).unlike(
          userId,
          params.storyId,
        );
      } catch (error) {
        return rethrowStoryLikeError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/:storyId/like-summary',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        return await createSocialStoryLikeService(
          getDb(request.server),
        ).getOwnerSummary(userId, params.storyId);
      } catch (error) {
        return rethrowStoryLikeError(error);
      }
    },
  );
};
