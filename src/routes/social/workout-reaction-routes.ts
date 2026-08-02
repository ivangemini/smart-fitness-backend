import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import { SocialGraphServiceError } from '../../services/social-graph/index.js';
import { SocialWorkoutPostServiceError } from '../../services/social-workout-post/index.js';
import {
  createSocialWorkoutReactionService,
  SocialWorkoutReactionServiceError,
} from '../../services/social-workout-reaction/index.js';
import { socialWorkoutPostParamsSchema } from './workout-post-schemas.js';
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

const rethrowReactionError = (error: unknown): never => {
  if (error instanceof SocialWorkoutReactionServiceError) {
    throw new AppError(409, error.code, 'Social profile is required');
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

export const registerSocialWorkoutReactionRoutes = (
  app: FastifyInstance,
): void => {
  app.get(
    '/v1/social/workout-posts/:postId/reaction',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialWorkoutPostParamsSchema.parse(request.params);
      try {
        const reaction = await createSocialWorkoutReactionService(
          getDb(request.server),
        ).get(userId, params.postId);
        return { reaction };
      } catch (error) {
        return rethrowReactionError(error);
      }
    },
  );

  app.put(
    '/v1/social/workout-posts/:postId/reaction',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('reaction_toggle'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialWorkoutPostParamsSchema.parse(request.params);
      try {
        const reaction = await createSocialWorkoutReactionService(
          getDb(request.server),
        ).react(userId, params.postId);
        return { reaction };
      } catch (error) {
        return rethrowReactionError(error);
      }
    },
  );

  app.delete(
    '/v1/social/workout-posts/:postId/reaction',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('reaction_toggle'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialWorkoutPostParamsSchema.parse(request.params);
      try {
        const reaction = await createSocialWorkoutReactionService(
          getDb(request.server),
        ).unreact(userId, params.postId);
        return { reaction };
      } catch (error) {
        return rethrowReactionError(error);
      }
    },
  );
};
