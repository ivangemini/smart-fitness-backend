import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import {
  getAdminPrincipal,
  requireAdminPermission,
} from '../../plugins/admin.js';
import {
  AdminPrivacyControlService,
  type AdminPrivacyControlOptions,
} from '../../services/admin/privacy-control.js';
import {
  adminWritePrivacyArtifactParamsSchema,
  adminWritePrivacyDeletionParamsSchema,
  adminWritePrivacyQueueQuerySchema,
} from './write-schemas.js';

type RequestServerContext = { db: Database };
const getDb = (server: unknown): Database =>
  (server as unknown as RequestServerContext).db;

export const registerAdminPrivacyWriteRoutes = (
  app: FastifyInstance,
  options: AdminPrivacyControlOptions = {},
): void => {
  app.get(
    '/v1/admin/privacy/exports',
    { preHandler: requireAdminPermission('admin.privacy.write') },
    async (request) => {
      const query = adminWritePrivacyQueueQuerySchema.parse(request.query);
      return new AdminPrivacyControlService(
        getDb(request.server),
        options,
      ).listExportArtifacts(query.limit);
    },
  );

  app.post(
    '/v1/admin/privacy/exports/:artifactReference/revoke',
    { preHandler: requireAdminPermission('admin.privacy.write') },
    async (request) => {
      const { artifactReference } = adminWritePrivacyArtifactParamsSchema.parse(
        request.params,
      );
      return new AdminPrivacyControlService(
        getDb(request.server),
        options,
      ).revokeExportArtifact({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        artifactReference,
      });
    },
  );

  app.post(
    '/v1/admin/privacy/exports/:artifactReference/schedule-cleanup',
    { preHandler: requireAdminPermission('admin.privacy.write') },
    async (request) => {
      const { artifactReference } = adminWritePrivacyArtifactParamsSchema.parse(
        request.params,
      );
      return new AdminPrivacyControlService(
        getDb(request.server),
        options,
      ).scheduleExportCleanup({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        artifactReference,
      });
    },
  );

  app.get(
    '/v1/admin/privacy/deletions/blocked',
    { preHandler: requireAdminPermission('admin.privacy.write') },
    async (request) => {
      const query = adminWritePrivacyQueueQuerySchema.parse(request.query);
      return new AdminPrivacyControlService(
        getDb(request.server),
        options,
      ).listBlockedDeletionReceipts(query.limit);
    },
  );

  app.post(
    '/v1/admin/privacy/deletions/:requestId/retry-cleanup',
    { preHandler: requireAdminPermission('admin.privacy.write') },
    async (request) => {
      const { requestId } = adminWritePrivacyDeletionParamsSchema.parse(
        request.params,
      );
      return new AdminPrivacyControlService(
        getDb(request.server),
        options,
      ).retryDeletionCleanup({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        deletionRequestId: requestId,
      });
    },
  );
};
