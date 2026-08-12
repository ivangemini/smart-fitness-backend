import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import { SOCIAL_STORY_REACTION_TYPES } from '../../schema/social-story-reactions.js';
import {
  createSocialStoryReactionService,
  SocialStoryReactionServiceError,
} from '../../services/social-story-reaction/index.js';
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

const storyReactionBodySchema = z
  .object({ reaction: z.enum(SOCIAL_STORY_REACTION_TYPES) })
  .strict();

const rethrowStoryReactionError = (error: unknown): never => {
  if (error instanceof SocialStoryReactionServiceError) {
    if (error.code === 'SOCIAL_PROFILE_REQUIRED') {
      throw new AppError(409, error.code, 'Social profile is required');
    }
    if (error.code === 'SOCIAL_STORY_SELF_REACTION_NOT_ALLOWED') {
      throw new AppError(
        400,
        error.code,
        'A Story owner cannot react to their own Story',
      );
    }
    throw new AppError(404, error.code, 'Social Story was not found');
  }
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialStoryReactionRoutes = (
  app: FastifyInstance,
): void => {
  app.get(
    '/v1/social/stories/:storyId/reaction',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        return await createSocialStoryReactionService(
          getDb(request.server),
        ).getState(userId, params.storyId);
      } catch (error) {
        return rethrowStoryReactionError(error);
      }
    },
  );

  app.put(
    '/v1/social/stories/:storyId/reaction',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('reaction_toggle'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      const body = storyReactionBodySchema.parse(request.body);
      try {
        return await createSocialStoryReactionService(getDb(request.server)).set(
          userId,
          params.storyId,
          body.reaction,
        );
      } catch (error) {
        return rethrowStoryReactionError(error);
      }
    },
  );

  app.delete(
    '/v1/social/stories/:storyId/reaction',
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
        return await createSocialStoryReactionService(
          getDb(request.server),
        ).clear(userId, params.storyId);
      } catch (error) {
        return rethrowStoryReactionError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/:storyId/reaction-summary',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        return await createSocialStoryReactionService(
          getDb(request.server),
        ).getOwnerSummary(userId, params.storyId);
      } catch (error) {
        return rethrowStoryReactionError(error);
      }
    },
  );
};
