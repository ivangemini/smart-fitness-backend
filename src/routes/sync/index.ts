import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  createSyncConflictResolutionService,
  createSyncService,
} from '../../services/sync/index.js';
import {
  syncConflictResolutionBodySchema,
  syncConflictResolutionParamsSchema,
  syncPullBodySchema,
  syncPushBodySchema,
} from './schemas.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const rethrowRepositoryError = (error: unknown): never => {
  const appError = repositoryErrorToAppError(error);
  if (appError) {
    throw appError;
  }
  throw error;
};

export const registerSyncRoutes = (app: FastifyInstance): void => {
  app.post('/v1/sync/push', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    const body = syncPushBodySchema.parse(request.body);
    const service = createSyncService(getDb(request.server));

    try {
      return await service.push(request.auth.user.id, {
        deviceId: body.deviceId,
        clientRevision: body.clientRevision,
        operations: body.operations.map((operation) => ({
          entityType: operation.entityType,
          entityId: operation.entityId,
          operationType: operation.operationType,
          baseRevision: operation.baseRevision,
          idempotencyKey: operation.idempotencyKey,
          ...(operation.payload === undefined
            ? {}
            : { payload: operation.payload }),
        })),
      });
    } catch (error) {
      return rethrowRepositoryError(error);
    }
  });

  app.post('/v1/sync/pull', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    const body = syncPullBodySchema.parse(request.body);
    const service = createSyncService(getDb(request.server));

    try {
      return await service.pull(request.auth.user.id, {
        deviceId: body.deviceId,
        clientRevision: body.clientRevision,
      });
    } catch (error) {
      return rethrowRepositoryError(error);
    }
  });

  app.post(
    '/v1/sync/conflicts/:conflictId/resolve',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }

      const params = syncConflictResolutionParamsSchema.parse(request.params);
      const body = syncConflictResolutionBodySchema.parse(request.body);
      const service = createSyncConflictResolutionService(
        getDb(request.server),
      );

      try {
        return await service.resolve(request.auth.user.id, {
          ...body,
          conflictId: params.conflictId,
        });
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );

  app.get('/v1/sync/status', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    const service = createSyncService(getDb(request.server));
    return service.status(request.auth.user.id);
  });
};
