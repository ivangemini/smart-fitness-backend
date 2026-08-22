import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import {
  getAdminPrincipal,
  requireAdminPermission,
} from '../../plugins/admin.js';
import { AdminKnowledgeControlService } from '../../services/admin/knowledge-control.js';
import {
  adminWriteKnowledgeQueueQuerySchema,
  adminWriteKnowledgeReviewSchema,
  adminWriteKnowledgeSourceAllowlistSchema,
  adminWriteKnowledgeSourceParamsSchema,
  adminWriteKnowledgeVersionParamsSchema,
} from './write-schemas.js';

type RequestServerContext = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestServerContext).db;

export const registerAdminKnowledgeWriteRoutes = (
  app: FastifyInstance,
): void => {
  app.get(
    '/v1/admin/knowledge/review-queue',
    { preHandler: requireAdminPermission('admin.knowledge.write') },
    async (request) => {
      const query = adminWriteKnowledgeQueueQuerySchema.parse(request.query);
      return new AdminKnowledgeControlService(
        getDb(request.server),
      ).listReviewQueue(query.limit);
    },
  );

  app.post(
    '/v1/admin/knowledge/versions/:versionId/review',
    { preHandler: requireAdminPermission('admin.knowledge.write') },
    async (request) => {
      const { versionId } = adminWriteKnowledgeVersionParamsSchema.parse(
        request.params,
      );
      const body = adminWriteKnowledgeReviewSchema.parse(request.body);
      return new AdminKnowledgeControlService(
        getDb(request.server),
      ).reviewVersion({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        versionId,
        decision: body.decision,
      });
    },
  );

  app.post(
    '/v1/admin/knowledge/versions/:versionId/publish',
    { preHandler: requireAdminPermission('admin.knowledge.write') },
    async (request) => {
      const { versionId } = adminWriteKnowledgeVersionParamsSchema.parse(
        request.params,
      );
      return new AdminKnowledgeControlService(
        getDb(request.server),
      ).publishVersion({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        versionId,
      });
    },
  );

  app.get(
    '/v1/admin/knowledge/sources',
    { preHandler: requireAdminPermission('admin.knowledge.write') },
    async (request) => {
      const query = adminWriteKnowledgeQueueQuerySchema.parse(request.query);
      return new AdminKnowledgeControlService(
        getDb(request.server),
      ).listSources(query.limit);
    },
  );

  app.put(
    '/v1/admin/knowledge/sources/:sourceId/allowlist',
    { preHandler: requireAdminPermission('admin.knowledge.write') },
    async (request) => {
      const { sourceId } = adminWriteKnowledgeSourceParamsSchema.parse(
        request.params,
      );
      const body = adminWriteKnowledgeSourceAllowlistSchema.parse(request.body);
      return new AdminKnowledgeControlService(
        getDb(request.server),
      ).setSourceAllowlisted({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        sourceId,
        allowlisted: body.allowlisted,
      });
    },
  );
};
