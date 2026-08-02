import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  createSocialProfileService,
  SocialProfileServiceError,
} from '../../services/social-profile/index.js';
import { bindSocialProfileAvatarBodySchema } from './schemas.js';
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

const rethrowManagedAvatarError = (error: unknown): never => {
  if (error instanceof SocialProfileServiceError) {
    if (
      error.code === 'SOCIAL_PROFILE_NOT_FOUND' ||
      error.code === 'SOCIAL_MEDIA_AVATAR_NOT_FOUND'
    ) {
      throw new AppError(404, error.code, 'Managed avatar was not found');
    }
    if (
      error.code === 'SOCIAL_MEDIA_AVATAR_INVALID_TYPE' ||
      error.code === 'SOCIAL_MEDIA_AVATAR_NOT_APPROVED' ||
      error.code === 'SOCIAL_MEDIA_AVATAR_STALE_STATE'
    ) {
      throw new AppError(409, error.code, 'Managed avatar is not attachable');
    }
  }
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialManagedAvatarRoutes = (
  app: FastifyInstance,
): void => {
  app.get(
    '/v1/social/profile/avatar',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      try {
        const asset = await createSocialProfileService(
          getDb(request.server),
        ).getOwnManagedAvatar(userId);
        return { asset };
      } catch (error) {
        return rethrowManagedAvatarError(error);
      }
    },
  );

  app.put(
    '/v1/social/profile/avatar',
    {
      preHandler: [
        requireAuth,
        createSocialWriteRateLimitPreHandler('profile_update'),
      ],
    },
    async (request) => {
      const userId = requireUserId(request);
      const body = bindSocialProfileAvatarBodySchema.parse(request.body);
      try {
        return await createSocialProfileService(
          getDb(request.server),
        ).bindOwnManagedAvatar(userId, body);
      } catch (error) {
        return rethrowManagedAvatarError(error);
      }
    },
  );
};
