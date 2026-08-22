import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import {
  getAdminPrincipal,
  requireAdminPermission,
} from '../../plugins/admin.js';
import { AdminDeliveryControlService } from '../../services/admin/delivery-control.js';
import { AdminSyncControlService } from '../../services/admin/sync-control.js';
import {
  adminWriteDeliveryJobParamsSchema,
  adminWriteDeliveryJobsQuerySchema,
  adminWriteSyncConflictParamsSchema,
  adminWriteSyncConflictResolutionSchema,
  adminWriteSyncConflictsQuerySchema,
} from './write-schemas.js';

type RequestServerContext = { db: Database };
const getDb = (server: unknown): Database =>
  (server as unknown as RequestServerContext).db;

export const registerAdminDeliverySyncWriteRoutes = (
  app: FastifyInstance,
): void => {
  app.get(
    '/v1/admin/delivery/jobs',
    { preHandler: requireAdminPermission('admin.delivery.write') },
    async (request) => {
      const query = adminWriteDeliveryJobsQuerySchema.parse(request.query);
      return new AdminDeliveryControlService(
        getDb(request.server),
      ).listFailedJobs(query.limit);
    },
  );

  app.post(
    '/v1/admin/delivery/jobs/:jobId/retry',
    { preHandler: requireAdminPermission('admin.delivery.write') },
    async (request) => {
      const { jobId } = adminWriteDeliveryJobParamsSchema.parse(request.params);
      return new AdminDeliveryControlService(getDb(request.server)).retryJob({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        jobId,
      });
    },
  );

  app.post(
    '/v1/admin/delivery/jobs/:jobId/invalidate-registration',
    { preHandler: requireAdminPermission('admin.delivery.write') },
    async (request) => {
      const { jobId } = adminWriteDeliveryJobParamsSchema.parse(request.params);
      return new AdminDeliveryControlService(
        getDb(request.server),
      ).invalidateRegistration({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        jobId,
      });
    },
  );

  app.get(
    '/v1/admin/sync/conflicts',
    { preHandler: requireAdminPermission('admin.sync.write') },
    async (request) => {
      const query = adminWriteSyncConflictsQuerySchema.parse(request.query);
      return new AdminSyncControlService(
        getDb(request.server),
      ).listResolvableConflicts(query.limit);
    },
  );

  app.post(
    '/v1/admin/sync/conflicts/:conflictId/resolve',
    { preHandler: requireAdminPermission('admin.sync.write') },
    async (request) => {
      const { conflictId } = adminWriteSyncConflictParamsSchema.parse(
        request.params,
      );
      const body = adminWriteSyncConflictResolutionSchema.parse(request.body);
      return new AdminSyncControlService(getDb(request.server)).resolveConflict(
        {
          actor: getAdminPrincipal(request),
          requestId: request.id,
          conflictId,
          expectedConflictRevision: body.expectedConflictRevision,
          expectedRemoteRevision: body.expectedRemoteRevision,
          choice: body.choice,
        },
      );
    },
  );
};
