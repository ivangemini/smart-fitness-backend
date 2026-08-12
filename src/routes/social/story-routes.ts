import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import type { ContentModerationProvider } from '../../modules/content-moderation/index.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  createSocialStoryService,
  SocialStoryMediaError,
  SocialStoryServiceError,
} from '../../services/social-story/index.js';
import {
  buildContentModerationOptions,
  mapContentModerationError,
} from './content-moderation.js';
import { registerSocialStoryExpansionRoutes } from './story-expansion-routes.js';
import { registerSocialStoryLikeRoutes } from './story-like-routes.js';
import { registerSocialStoryReactionRoutes } from './story-reaction-routes.js';
import {
  createSocialStoryBodySchema,
  socialStoryListQuerySchema,
  socialStoryParamsSchema,
} from './story-schemas.js';
import { createSocialWriteRateLimitPreHandler } from './write-rate-limit.js';

type RequestWithDb = { db: Database };
type AppWithConfig = FastifyInstance & { config: AppConfig };

export type SocialStoryRouteOptions = {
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

const rethrowStoryError = (error: unknown): never => {
  const moderationError = mapContentModerationError(error);
  if (moderationError) throw moderationError;
  if (error instanceof SocialStoryMediaError) {
    if (error.code === 'SOCIAL_STORY_MEDIA_NOT_FOUND') {
      throw new AppError(404, error.code, 'Managed story image was not found');
    }
    throw new AppError(
      409,
      error.code,
      'Managed story image is not attachable',
    );
  }
  if (error instanceof SocialStoryServiceError) {
    if (error.code === 'SOCIAL_PROFILE_REQUIRED') {
      throw new AppError(409, error.code, 'Social profile is required');
    }
    if (error.code === 'SOCIAL_STORY_NOT_FOUND') {
      throw new AppError(404, error.code, 'Social story was not found');
    }
    if (error.code === 'SOCIAL_STORY_IDEMPOTENCY_KEY_REUSE') {
      throw new AppError(409, error.code, 'Story idempotency key was reused');
    }
    if (error.code === 'SOCIAL_STORY_INVALID_CURSOR') {
      throw new AppError(400, error.code, 'Story cursor is invalid');
    }
    throw new AppError(500, error.code, 'Social story media is invalid');
  }
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialStoryRoutes = (
  app: FastifyInstance,
  options: SocialStoryRouteOptions = {},
): void => {
  const moderationOptions = buildContentModerationOptions(
    (app as AppWithConfig).config,
    options.contentModerationProvider,
  );

  app.post(
    '/v1/social/stories',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('story_create'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const body = createSocialStoryBodySchema.parse(request.body);
      try {
        const story = await createSocialStoryService(getDb(request.server), {
          contentModeration: moderationOptions,
        }).create(userId, {
          idempotencyKey: body.idempotencyKey,
          caption: body.caption ?? null,
          overlay: body.overlay ?? null,
          ...(body.audience !== undefined ? { audience: body.audience } : {}),
          image: body.image,
        });
        return { story };
      } catch (error) {
        return rethrowStoryError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const query = socialStoryListQuerySchema.parse(request.query);
      try {
        return await createSocialStoryService(getDb(request.server)).listHome(
          userId,
          {
            limit: query.limit,
            ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
          },
        );
      } catch (error) {
        return rethrowStoryError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/:storyId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        const story = await createSocialStoryService(getDb(request.server)).get(
          userId,
          params.storyId,
        );
        return { story };
      } catch (error) {
        return rethrowStoryError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/:storyId/caption',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        return await createSocialStoryService(getDb(request.server)).getCaption(
          userId,
          params.storyId,
        );
      } catch (error) {
        return rethrowStoryError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/:storyId/overlay',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        return await createSocialStoryService(getDb(request.server)).getOverlay(
          userId,
          params.storyId,
        );
      } catch (error) {
        return rethrowStoryError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/:storyId/audience',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        return await createSocialStoryService(getDb(request.server)).getAudience(
          userId,
          params.storyId,
        );
      } catch (error) {
        return rethrowStoryError(error);
      }
    },
  );

  app.post(
    '/v1/social/stories/:storyId/view',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        await createSocialStoryService(getDb(request.server)).markViewed(
          userId,
          params.storyId,
        );
        return { success: true };
      } catch (error) {
        return rethrowStoryError(error);
      }
    },
  );

  app.delete(
    '/v1/social/stories/:storyId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      try {
        await createSocialStoryService(getDb(request.server)).deleteOwn(
          userId,
          params.storyId,
        );
        return { success: true };
      } catch (error) {
        return rethrowStoryError(error);
      }
    },
  );

  registerSocialStoryExpansionRoutes(app, options);
  registerSocialStoryLikeRoutes(app);
  registerSocialStoryReactionRoutes(app);
};