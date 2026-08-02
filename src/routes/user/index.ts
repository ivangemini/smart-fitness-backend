import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { createProfileService } from '../../services/profile/index.js';
import type { UpdateProfileInput } from '../../services/profile/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { updateProfileBodySchema } from './schemas.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const formatProfileResponse = (profile: {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
}) => ({
  user: profile,
});

const buildUpdateProfileInput = (body: {
  displayName?: string | null | undefined;
  avatarUrl?: string | null | undefined;
}): UpdateProfileInput => {
  const update: UpdateProfileInput = {};
  if (body.displayName !== undefined) {
    update.displayName = body.displayName;
  }
  if (body.avatarUrl !== undefined) {
    update.avatarUrl = body.avatarUrl;
  }

  return update as UpdateProfileInput;
};

export const registerUserRoutes = (app: FastifyInstance): void => {
  app.get('/v1/user', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    const service = createProfileService(getDb(request.server));
    try {
      return formatProfileResponse(
        await service.getProfile(request.auth.user.id),
      );
    } catch (error) {
      const appError = repositoryErrorToAppError(error);
      if (appError) {
        throw appError;
      }
      throw error;
    }
  });

  app.patch('/v1/user', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    const body = updateProfileBodySchema.parse(request.body);
    const service = createProfileService(getDb(request.server));
    try {
      return formatProfileResponse(
        await service.updateProfile(
          request.auth.user.id,
          buildUpdateProfileInput(body),
        ),
      );
    } catch (error) {
      const appError = repositoryErrorToAppError(error);
      if (appError) {
        throw appError;
      }
      throw error;
    }
  });
};
