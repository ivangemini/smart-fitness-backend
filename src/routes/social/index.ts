import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import type { ContentModerationProvider } from '../../modules/content-moderation/index.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type { SocialMediaImageValidator } from '../../modules/social-media/index.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  createSocialGraphService,
  SocialGraphServiceError,
} from '../../services/social-graph/index.js';
import {
  createSocialProfileService,
  SocialProfileServiceError,
  type UpsertOwnSocialProfileInput,
} from '../../services/social-profile/index.js';
import {
  buildContentModerationOptions,
  mapContentModerationError,
} from './content-moderation.js';
import { registerSocialManagedAvatarRoutes } from './managed-avatar-routes.js';
import { registerSocialMediaRoutes } from './media-routes.js';
import { registerSocialNotificationRoutes } from './notification-routes.js';
import {
  socialProfileParamsSchema,
  socialRelationshipListQuerySchema,
  upsertSocialProfileBodySchema,
} from './schemas.js';
import { registerSocialStoryRoutes } from './story-routes.js';
import { registerSocialWorkoutPostRoutes } from './workout-post-routes.js';
import { createSocialWriteRateLimitPreHandler } from './write-rate-limit.js';

type RequestWithDb = { db: Database };
type AppWithConfig = FastifyInstance & { config: AppConfig };

export type SocialRouteOptions = {
  contentModerationProvider?: ContentModerationProvider;
  objectStorageProvider?: PrivateObjectStorageProvider;
  mediaDeliveryProvider?: ManagedMediaDeliveryProvider;
  socialMediaImageValidator?: SocialMediaImageValidator;
};

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const buildUpsertInput = (body: {
  username: string;
  displayName?: string | undefined;
  bio?: string | null | undefined;
  visibility?: 'public' | 'private' | undefined;
}): UpsertOwnSocialProfileInput => {
  const input: UpsertOwnSocialProfileInput = { username: body.username };
  if (body.displayName !== undefined) input.displayName = body.displayName;
  if (body.bio !== undefined) input.bio = body.bio;
  if (body.visibility !== undefined) input.visibility = body.visibility;
  return input;
};

const mapSocialServiceError = (error: unknown): AppError | null => {
  const moderationError = mapContentModerationError(error);
  if (moderationError) return moderationError;
  if (error instanceof SocialProfileServiceError) {
    if (error.code === 'SOCIAL_USERNAME_TAKEN') {
      return new AppError(409, error.code, 'Username is already taken');
    }
    if (error.code === 'SOCIAL_PROFILE_PRIVATE') {
      return new AppError(403, error.code, 'Social profile is private');
    }
    return new AppError(404, error.code, 'Social profile not found');
  }
  if (!(error instanceof SocialGraphServiceError)) return null;
  if (
    error.code === 'SOCIAL_SELF_RELATION' ||
    error.code === 'SOCIAL_RELATION_LIST_INVALID_CURSOR'
  ) {
    return new AppError(400, error.code, 'Invalid social relation request');
  }
  if (error.code === 'SOCIAL_PROFILE_REQUIRED') {
    return new AppError(409, error.code, 'Social profile is required');
  }
  if (
    error.code === 'SOCIAL_PROFILE_BLOCKED_BY_VIEWER' ||
    error.code === 'SOCIAL_PROFILE_PRIVATE' ||
    error.code === 'SOCIAL_RELATION_BLOCKED'
  ) {
    return new AppError(403, error.code, 'Social relation is not available');
  }
  return new AppError(404, error.code, 'Social relation was not found');
};

const rethrowSocialError = (error: unknown): never => {
  const socialError = mapSocialServiceError(error);
  if (socialError) throw socialError;
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialRoutes = (
  app: FastifyInstance,
  options: SocialRouteOptions = {},
): void => {
  const config = (app as AppWithConfig).config;
  const moderationOptions = buildContentModerationOptions(
    config,
    options.contentModerationProvider,
  );

  app.get(
    '/v1/social/capabilities',
    { preHandler: requireAuth },
    async (request) => {
      requireUserId(request);
      return {
        capabilities: {
          schemaVersion: 1,
          textModeration: {
            schemaVersion: 1,
            enforcementRequired: moderationOptions.enforcementEnabled,
            reviewRequiredBehavior: 'not_public' as const,
          },
        },
      };
    },
  );

  app.get(
    '/v1/social/profile',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      try {
        const profile = await createSocialProfileService(
          getDb(request.server),
        ).getOwnProfile(userId);
        return { profile };
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.put(
    '/v1/social/profile',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('profile_update'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const body = upsertSocialProfileBodySchema.parse(request.body);
      try {
        const profile = await createSocialProfileService(
          getDb(request.server),
          { contentModeration: moderationOptions },
        ).upsertOwnProfile(userId, buildUpsertInput(body));
        return { profile };
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.get(
    '/v1/social/followers',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const query = socialRelationshipListQuerySchema.parse(request.query);
      try {
        return await createSocialGraphService(
          getDb(request.server),
        ).listFollowers(userId, query);
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.get(
    '/v1/social/following',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const query = socialRelationshipListQuerySchema.parse(request.query);
      try {
        return await createSocialGraphService(
          getDb(request.server),
        ).listFollowing(userId, query);
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.get(
    '/v1/social/follow-requests/incoming',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const query = socialRelationshipListQuerySchema.parse(request.query);
      try {
        return await createSocialGraphService(
          getDb(request.server),
        ).listIncomingFollowRequests(userId, query);
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.get(
    '/v1/social/follow-requests/outgoing',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const query = socialRelationshipListQuerySchema.parse(request.query);
      try {
        return await createSocialGraphService(
          getDb(request.server),
        ).listOutgoingFollowRequests(userId, query);
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.get(
    '/v1/social/profiles/:username',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialProfileParamsSchema.parse(request.params);
      try {
        return await createSocialGraphService(
          getDb(request.server),
        ).getProfileView(userId, params.username);
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.post(
    '/v1/social/profiles/:username/follow',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('follow_create'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialProfileParamsSchema.parse(request.params);
      try {
        const relationship = await createSocialGraphService(
          getDb(request.server),
        ).follow(userId, params.username);
        return { relationship };
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.delete(
    '/v1/social/profiles/:username/follow',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialProfileParamsSchema.parse(request.params);
      try {
        const relationship = await createSocialGraphService(
          getDb(request.server),
        ).unfollow(userId, params.username);
        return { relationship };
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.post(
    '/v1/social/follow-requests/:username/approve',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialProfileParamsSchema.parse(request.params);
      try {
        const relationship = await createSocialGraphService(
          getDb(request.server),
        ).approveFollowRequest(userId, params.username);
        return { relationship };
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.post(
    '/v1/social/follow-requests/:username/reject',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialProfileParamsSchema.parse(request.params);
      try {
        const relationship = await createSocialGraphService(
          getDb(request.server),
        ).rejectFollowRequest(userId, params.username);
        return { relationship };
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.post(
    '/v1/social/profiles/:username/block',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialProfileParamsSchema.parse(request.params);
      try {
        const relationship = await createSocialGraphService(
          getDb(request.server),
        ).block(userId, params.username);
        return { relationship };
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  app.delete(
    '/v1/social/profiles/:username/block',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialProfileParamsSchema.parse(request.params);
      try {
        const relationship = await createSocialGraphService(
          getDb(request.server),
        ).unblock(userId, params.username);
        return { relationship };
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );

  registerSocialManagedAvatarRoutes(app);
  registerSocialMediaRoutes(app, {
    uploadsEnabled: config.SOCIAL_MEDIA_UPLOADS_ENABLED === true,
    ...(options.objectStorageProvider
      ? { objectStorageProvider: options.objectStorageProvider }
      : {}),
    ...(options.mediaDeliveryProvider
      ? { mediaDeliveryProvider: options.mediaDeliveryProvider }
      : {}),
    ...(options.socialMediaImageValidator
      ? { imageValidator: options.socialMediaImageValidator }
      : {}),
  });
  registerSocialNotificationRoutes(app);
  registerSocialStoryRoutes(app, {
    ...(options.contentModerationProvider
      ? { contentModerationProvider: options.contentModerationProvider }
      : {}),
  });
  registerSocialWorkoutPostRoutes(app, {
    ...(options.contentModerationProvider
      ? { contentModerationProvider: options.contentModerationProvider }
      : {}),
  });
};
