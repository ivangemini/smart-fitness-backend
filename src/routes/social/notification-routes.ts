import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  createSocialNotificationService,
  SocialNotificationServiceError,
} from '../../services/social-notification/index.js';
import {
  socialNotificationListQuerySchema,
  socialNotificationParamsSchema,
} from './notification-schemas.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const rethrowNotificationError = (error: unknown): never => {
  if (error instanceof SocialNotificationServiceError) {
    if (error.code === 'SOCIAL_NOTIFICATION_NOT_FOUND') {
      throw new AppError(404, error.code, 'Social notification was not found');
    }
    throw new AppError(400, error.code, 'Invalid social notification request');
  }
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialNotificationRoutes = (
  app: FastifyInstance,
): void => {
  app.get(
    '/v1/social/notifications',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const query = socialNotificationListQuerySchema.parse(request.query);
      try {
        return await createSocialNotificationService(
          getDb(request.server),
        ).list(userId, {
          limit: query.limit,
          ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
        });
      } catch (error) {
        return rethrowNotificationError(error);
      }
    },
  );

  app.put(
    '/v1/social/notifications/:notificationId/read',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const params = socialNotificationParamsSchema.parse(request.params);
      try {
        const notification = await createSocialNotificationService(
          getDb(request.server),
        ).markRead(userId, params.notificationId);
        return { notification };
      } catch (error) {
        return rethrowNotificationError(error);
      }
    },
  );
};
