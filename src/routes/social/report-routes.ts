import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  createSocialReportService,
  SocialReportServiceError,
} from '../../services/social-report/index.js';
import { createSocialReportBodySchema } from './report-schemas.js';
import { socialProfileParamsSchema } from './schemas.js';
import { createSocialWriteRateLimitPreHandler } from './write-rate-limit.js';
import { socialWorkoutCommentParamsSchema } from './workout-comment-schemas.js';
import { socialWorkoutPostParamsSchema } from './workout-post-schemas.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const rethrowReportError = (error: unknown): never => {
  if (error instanceof SocialReportServiceError) {
    if (error.code === 'SOCIAL_REPORT_SELF_NOT_ALLOWED') {
      throw new AppError(
        400,
        error.code,
        'A social target cannot report itself',
      );
    }
    throw new AppError(404, error.code, 'Social report target was not found');
  }
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

const reportPreHandler = [
  requireAuth,
  createSocialWriteRateLimitPreHandler('report_create'),
];

export const registerSocialReportRoutes = (app: FastifyInstance): void => {
  app.post(
    '/v1/social/reports/profiles/:username',
    { preHandler: reportPreHandler },
    async (request) => {
      const reporterUserId = requireUserId(request);
      const params = socialProfileParamsSchema.parse(request.params);
      const body = createSocialReportBodySchema.parse(request.body);
      try {
        const report = await createSocialReportService(
          getDb(request.server),
        ).reportProfile(reporterUserId, params.username, body.reason);
        return { report };
      } catch (error) {
        return rethrowReportError(error);
      }
    },
  );

  app.post(
    '/v1/social/reports/workout-posts/:postId',
    { preHandler: reportPreHandler },
    async (request) => {
      const reporterUserId = requireUserId(request);
      const params = socialWorkoutPostParamsSchema.parse(request.params);
      const body = createSocialReportBodySchema.parse(request.body);
      try {
        const report = await createSocialReportService(
          getDb(request.server),
        ).reportWorkoutPost(reporterUserId, params.postId, body.reason);
        return { report };
      } catch (error) {
        return rethrowReportError(error);
      }
    },
  );

  app.post(
    '/v1/social/reports/workout-posts/:postId/comments/:commentId',
    { preHandler: reportPreHandler },
    async (request) => {
      const reporterUserId = requireUserId(request);
      const params = socialWorkoutCommentParamsSchema.parse(request.params);
      const body = createSocialReportBodySchema.parse(request.body);
      try {
        const report = await createSocialReportService(
          getDb(request.server),
        ).reportWorkoutComment(
          reporterUserId,
          params.postId,
          params.commentId,
          body.reason,
        );
        return { report };
      } catch (error) {
        return rethrowReportError(error);
      }
    },
  );
};
