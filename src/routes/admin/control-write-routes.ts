import type { FastifyInstance } from 'fastify';

import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import {
  getAdminPrincipal,
  requireAdmin,
  requireAdminPermission,
} from '../../plugins/admin.js';
import { AdminControlPlaneService } from '../../services/admin/control-plane.js';
import {
  adminWriteAuditQuerySchema,
  adminWriteFeatureFlagParamsSchema,
  adminWriteFeatureFlagSchema,
  adminWriteRoleAssignmentSchema,
  adminWriteSuspensionSchema,
  adminWriteUserParamsSchema,
} from './write-schemas.js';

type RequestServerContext = {
  config: Partial<AppConfig>;
  db: Database;
};
const getServerContext = (server: unknown): RequestServerContext =>
  server as unknown as RequestServerContext;
const getDb = (server: unknown): Database => getServerContext(server).db;
const getBootstrapEmails = (server: unknown): readonly string[] =>
  getServerContext(server).config.ADMIN_USER_EMAILS ?? [];

export const registerAdminControlWriteRoutes = (app: FastifyInstance): void => {
  app.get(
    '/v1/admin/users/:userId/control',
    { preHandler: requireAdmin },
    async (request) => {
      const { userId } = adminWriteUserParamsSchema.parse(request.params);
      return new AdminControlPlaneService(
        getDb(request.server),
      ).getAccountControl(userId);
    },
  );

  app.put(
    '/v1/admin/users/:userId/suspension',
    { preHandler: requireAdminPermission('admin.users.suspend') },
    async (request) => {
      const { userId } = adminWriteUserParamsSchema.parse(request.params);
      const body = adminWriteSuspensionSchema.parse(request.body);
      return new AdminControlPlaneService(getDb(request.server)).setSuspension({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        userId,
        suspended: body.suspended,
        bootstrapEmails: getBootstrapEmails(request.server),
        ...(body.reasonCode === undefined
          ? {}
          : { reasonCode: body.reasonCode }),
      });
    },
  );

  app.post(
    '/v1/admin/users/:userId/sessions/revoke',
    { preHandler: requireAdminPermission('admin.sessions.revoke') },
    async (request) => {
      const { userId } = adminWriteUserParamsSchema.parse(request.params);
      return new AdminControlPlaneService(getDb(request.server)).revokeSessions(
        {
          actor: getAdminPrincipal(request),
          requestId: request.id,
          userId,
          bootstrapEmails: getBootstrapEmails(request.server),
        },
      );
    },
  );

  app.get(
    '/v1/admin/roles',
    { preHandler: requireAdminPermission('admin.rbac.manage') },
    async (request) =>
      new AdminControlPlaneService(getDb(request.server)).listRoles(),
  );

  app.put(
    '/v1/admin/roles/:userId',
    { preHandler: requireAdminPermission('admin.rbac.manage') },
    async (request) => {
      const { userId } = adminWriteUserParamsSchema.parse(request.params);
      const body = adminWriteRoleAssignmentSchema.parse(request.body);
      return new AdminControlPlaneService(getDb(request.server)).setRole({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        userId,
        role: body.role,
        active: body.active,
      });
    },
  );

  app.get(
    '/v1/admin/audit',
    { preHandler: requireAdminPermission('admin.audit.read') },
    async (request) => {
      const query = adminWriteAuditQuerySchema.parse(request.query);
      return new AdminControlPlaneService(getDb(request.server)).listAudit(
        query,
      );
    },
  );

  app.get(
    '/v1/admin/feature-flags',
    { preHandler: requireAdmin },
    async (request) =>
      new AdminControlPlaneService(getDb(request.server)).listFeatureFlags(),
  );

  app.put(
    '/v1/admin/feature-flags/:key',
    { preHandler: requireAdminPermission('admin.feature_flags.write') },
    async (request) => {
      const { key } = adminWriteFeatureFlagParamsSchema.parse(request.params);
      const body = adminWriteFeatureFlagSchema.parse(request.body);
      return new AdminControlPlaneService(getDb(request.server)).setFeatureFlag(
        {
          actor: getAdminPrincipal(request),
          requestId: request.id,
          key,
          enabled: body.enabled,
          ...(body.description === undefined
            ? {}
            : { description: body.description }),
        },
      );
    },
  );
};
