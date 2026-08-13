import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import { labDocumentParamsSchema } from './schemas.js';
import { toLabDocumentDto } from './mappers.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  ((server as unknown) as RequestWithDb).db;

export const registerLabLifecycleRoutes = (
  app: FastifyInstance,
  options: { processingAvailable?: boolean } = {},
): void => {
  app.post(
    '/v1/labs/documents/:documentId/retry',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      if (options.processingAvailable !== true) {
        throw new AppError(
          503,
          'LAB_PROCESSING_UNAVAILABLE',
          'Lab processing is not configured',
        );
      }

      const { documentId } = labDocumentParamsSchema.parse(request.params);
      const repositories = createRepositoryLayer(getDb(request.server));
      try {
        const document = await repositories.labLifecycle.retryFailedExtraction({
          userId: request.auth.user.id,
          documentId,
          now: new Date(),
        });
        if (!document) {
          throw new AppError(
            409,
            'LAB_RETRY_NOT_AVAILABLE',
            'Lab document is not in a retryable failed state',
          );
        }
        return { document: toLabDocumentDto(document) };
      } catch (error) {
        const repositoryError = repositoryErrorToAppError(error);
        if (repositoryError) throw repositoryError;
        throw error;
      }
    },
  );
};
