import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  createSocialProfileService,
  SocialProfileServiceError,
  type UpsertOwnSocialProfileInput,
} from '../../services/social-profile/index.js';
import {
  socialProfileParamsSchema,
  upsertSocialProfileBodySchema,
} from './schemas.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const buildUpsertInput = (body: {
  username: string;
  displayName?: string | null | undefined;
  bio?: string | null | undefined;
  avatarUrl?: string | null | undefined;
  visibility?: 'public' | 'private' | undefined;
}): UpsertOwnSocialProfileInput => {
  const input: UpsertOwnSocialProfileInput = { username: body.username };
  if (body.displayName !== undefined) input.displayName = body.displayName;
  if (body.bio !== undefined) input.bio = body.bio;
  if (body.avatarUrl !== undefined) input.avatarUrl = body.avatarUrl;
  if (body.visibility !== undefined) input.visibility = body.visibility;
  return input;
};

const mapSocialServiceError = (error: unknown): AppError | null => {
  if (!(error instanceof SocialProfileServiceError)) return null;
  if (error.code === 'SOCIAL_USERNAME_TAKEN') {
    return new AppError(409, error.code, 'Username is already taken');
  }
  if (error.code === 'SOCIAL_PROFILE_PRIVATE') {
    return new AppError(403, error.code, 'Social profile is private');
  }
  return new AppError(404, error.code, 'Social profile not found');
};

const rethrowSocialError = (error: unknown): never => {
  const socialError = mapSocialServiceError(error);
  if (socialError) throw socialError;
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerSocialRoutes = (app: FastifyInstance): void => {
  app.get('/v1/social/profile', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }
    try {
      const profile = await createSocialProfileService(
        getDb(request.server),
      ).getOwnProfile(request.auth.user.id);
      return { profile };
    } catch (error) {
      return rethrowSocialError(error);
    }
  });

  app.put('/v1/social/profile', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }
    const body = upsertSocialProfileBodySchema.parse(request.body);
    try {
      const profile = await createSocialProfileService(
        getDb(request.server),
      ).upsertOwnProfile(request.auth.user.id, buildUpsertInput(body));
      return { profile };
    } catch (error) {
      return rethrowSocialError(error);
    }
  });

  app.get(
    '/v1/social/profiles/:username',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      const params = socialProfileParamsSchema.parse(request.params);
      try {
        const profile = await createSocialProfileService(
          getDb(request.server),
        ).getProfileByUsername(request.auth.user.id, params.username);
        return { profile };
      } catch (error) {
        return rethrowSocialError(error);
      }
    },
  );
};
