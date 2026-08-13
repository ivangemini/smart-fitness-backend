import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import type { ContentModerationProvider } from '../../modules/content-moderation/index.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  createSocialStoryArchiveService,
  createSocialStoryAudienceService,
  createSocialStoryReplyService,
  SocialStoryArchiveServiceError,
  SocialStoryAudienceServiceError,
  SocialStoryReplyServiceError,
} from '../../services/social-story-expansion/index.js';
import {
  buildContentModerationOptions,
  mapContentModerationError,
} from './content-moderation.js';
import {
  socialStoryListQuerySchema,
  socialStoryParamsSchema,
} from './story-schemas.js';
import { createSocialWriteRateLimitPreHandler } from './write-rate-limit.js';

type RequestWithDb = { db: Database };
type AppWithConfig = FastifyInstance & { config: AppConfig };

export type SocialStoryExpansionRouteOptions = {
  contentModerationProvider?: ContentModerationProvider;
};

const usernameParamsSchema = z
  .object({ username: z.string().trim().min(3).max(30) })
  .strict();
const replyParamsSchema = z.object({ replyId: z.string().uuid() }).strict();
const highlightParamsSchema = z
  .object({ highlightId: z.string().uuid() })
  .strict();
const highlightStoryParamsSchema = z
  .object({ highlightId: z.string().uuid(), storyId: z.string().uuid() })
  .strict();
const createReplyBodySchema = z
  .object({
    schemaVersion: z.literal(1),
    idempotencyKey: z.string().trim().min(16).max(128),
    body: z.string().trim().min(1).max(1000),
  })
  .strict();
const createHighlightBodySchema = z
  .object({
    schemaVersion: z.literal(1),
    title: z.string().trim().min(1).max(80),
  })
  .strict();
const highlightItemBodySchema = z
  .object({
    schemaVersion: z.literal(1),
    position: z.number().int().min(0).max(99),
  })
  .strict();
const pushPreferenceBodySchema = z
  .object({ schemaVersion: z.literal(1), requestedEnabled: z.boolean() })
  .strict();

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const rethrowExpansionError = (error: unknown): never => {
  const moderationError = mapContentModerationError(error);
  if (moderationError) throw moderationError;

  if (error instanceof SocialStoryAudienceServiceError) {
    if (
      error.code === 'SOCIAL_PROFILE_NOT_FOUND' ||
      error.code === 'SOCIAL_STORY_NOT_FOUND'
    ) {
      throw new AppError(
        404,
        error.code,
        'Social story resource was not found',
      );
    }
    if (error.code === 'SOCIAL_STORY_INVALID_CURSOR') {
      throw new AppError(400, error.code, 'Story cursor is invalid');
    }
    throw new AppError(409, error.code, 'Close Friends membership is invalid');
  }

  if (error instanceof SocialStoryReplyServiceError) {
    if (
      error.code === 'SOCIAL_STORY_NOT_FOUND' ||
      error.code === 'SOCIAL_STORY_REPLY_NOT_FOUND'
    ) {
      throw new AppError(404, error.code, 'Story reply resource was not found');
    }
    if (error.code === 'SOCIAL_STORY_INVALID_CURSOR') {
      throw new AppError(400, error.code, 'Story cursor is invalid');
    }
    if (error.code === 'SOCIAL_STORY_REPLY_FORBIDDEN') {
      throw new AppError(403, error.code, 'Story reply is not allowed');
    }
    throw new AppError(
      409,
      error.code,
      'Story reply idempotency key was reused',
    );
  }

  if (error instanceof SocialStoryArchiveServiceError) {
    if (error.code === 'SOCIAL_STORY_INVALID_CURSOR') {
      throw new AppError(400, error.code, 'Story cursor is invalid');
    }
    if (error.code === 'SOCIAL_STORY_HIGHLIGHT_NOT_FOUND') {
      throw new AppError(404, error.code, 'Story highlight was not found');
    }
    throw new AppError(409, error.code, 'Story archive operation is invalid');
  }

  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialStoryExpansionRoutes = (
  app: FastifyInstance,
  options: SocialStoryExpansionRouteOptions = {},
): void => {
  const moderationOptions = buildContentModerationOptions(
    (app as AppWithConfig).config,
    options.contentModerationProvider,
  );

  app.get(
    '/v1/social/stories/close-friends',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const query = socialStoryListQuerySchema.parse(request.query);
      try {
        return await createSocialStoryAudienceService(
          getDb(request.server),
        ).listCloseFriends(userId, {
          limit: query.limit,
          ...(query.cursor ? { cursor: query.cursor } : {}),
        });
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.put(
    '/v1/social/stories/close-friends/:username',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('follow_create'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = usernameParamsSchema.parse(request.params);
      try {
        return await createSocialStoryAudienceService(
          getDb(request.server),
        ).addCloseFriend(userId, params.username);
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.delete(
    '/v1/social/stories/close-friends/:username',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = usernameParamsSchema.parse(request.params);
      try {
        await createSocialStoryAudienceService(
          getDb(request.server),
        ).removeCloseFriend(userId, params.username);
        return { success: true };
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/:storyId/viewers',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      const query = socialStoryListQuerySchema.parse(request.query);
      try {
        return await createSocialStoryAudienceService(
          getDb(request.server),
        ).listViewers(userId, params.storyId, {
          limit: query.limit,
          ...(query.cursor ? { cursor: query.cursor } : {}),
        });
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.post(
    '/v1/social/stories/:storyId/replies',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('comment_create'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      const body = createReplyBodySchema.parse(request.body);
      try {
        return await createSocialStoryReplyService(getDb(request.server), {
          contentModeration: moderationOptions,
        }).create(userId, params.storyId, {
          idempotencyKey: body.idempotencyKey,
          body: body.body,
        });
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/:storyId/replies',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialStoryParamsSchema.parse(request.params);
      const query = socialStoryListQuerySchema.parse(request.query);
      try {
        return await createSocialStoryReplyService(
          getDb(request.server),
        ).listOwned(userId, params.storyId, {
          limit: query.limit,
          ...(query.cursor ? { cursor: query.cursor } : {}),
        });
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.delete(
    '/v1/social/stories/replies/:replyId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = replyParamsSchema.parse(request.params);
      try {
        await createSocialStoryReplyService(getDb(request.server)).deleteOwn(
          userId,
          params.replyId,
        );
        return { success: true };
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/archive',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const query = socialStoryListQuerySchema.parse(request.query);
      try {
        return await createSocialStoryArchiveService(
          getDb(request.server),
        ).listArchive(userId, {
          limit: query.limit,
          ...(query.cursor ? { cursor: query.cursor } : {}),
        });
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.post(
    '/v1/social/stories/highlights',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('profile_update'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const body = createHighlightBodySchema.parse(request.body);
      try {
        return await createSocialStoryArchiveService(
          getDb(request.server),
        ).createHighlight(userId, body.title);
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/highlights',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      try {
        const items = await createSocialStoryArchiveService(
          getDb(request.server),
        ).listHighlights(userId);
        return { schemaVersion: 1, items };
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/highlights/:highlightId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = highlightParamsSchema.parse(request.params);
      try {
        return await createSocialStoryArchiveService(
          getDb(request.server),
        ).getHighlightItems(userId, params.highlightId);
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.delete(
    '/v1/social/stories/highlights/:highlightId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = highlightParamsSchema.parse(request.params);
      try {
        await createSocialStoryArchiveService(
          getDb(request.server),
        ).deleteHighlight(userId, params.highlightId);
        return { success: true };
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.put(
    '/v1/social/stories/highlights/:highlightId/items/:storyId',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('profile_update'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = highlightStoryParamsSchema.parse(request.params);
      const body = highlightItemBodySchema.parse(request.body);
      try {
        await createSocialStoryArchiveService(
          getDb(request.server),
        ).addHighlightItem(
          userId,
          params.highlightId,
          params.storyId,
          body.position,
        );
        return { success: true };
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.delete(
    '/v1/social/stories/highlights/:highlightId/items/:storyId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = highlightStoryParamsSchema.parse(request.params);
      try {
        await createSocialStoryArchiveService(
          getDb(request.server),
        ).removeHighlightItem(userId, params.highlightId, params.storyId);
        return { success: true };
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.get(
    '/v1/social/stories/push-preference',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      try {
        return await createSocialStoryArchiveService(
          getDb(request.server),
        ).getPushPreference(userId);
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );

  app.put(
    '/v1/social/stories/push-preference',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('profile_update'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const body = pushPreferenceBodySchema.parse(request.body);
      try {
        return await createSocialStoryArchiveService(
          getDb(request.server),
        ).setPushPreference(userId, body.requestedEnabled);
      } catch (error) {
        return rethrowExpansionError(error);
      }
    },
  );
};
