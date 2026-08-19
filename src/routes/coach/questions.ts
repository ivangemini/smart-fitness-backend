import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import type { StructuredModelClient } from '../../modules/coach/agents/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { createCoachQuestionService } from '../../services/coach/index.js';
import { askCoachQuestionBodySchema } from './schemas.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const rethrowRepositoryError = (error: unknown): never => {
  const appError = repositoryErrorToAppError(error);
  if (appError) throw appError;
  throw error;
};

export const registerCoachQuestionRoutes = (
  app: FastifyInstance,
  options: { modelClient?: StructuredModelClient } = {},
): void => {
  app.post(
    '/v1/coach/questions',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(
          401,
          'AUTH_INVALID_TOKEN',
          'Invalid access token',
        );
      }
      if (!options.modelClient) {
        throw new AppError(
          503,
          'COACH_QUESTION_MODEL_UNAVAILABLE',
          'Coach question answering is not configured',
        );
      }
      const body = askCoachQuestionBodySchema.parse(request.body);
      try {
        return await createCoachQuestionService(getDb(request.server), {
          modelClient: options.modelClient,
        }).askQuestion(request.auth.user.id, body.question);
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );
};
