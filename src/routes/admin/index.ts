import type { FastifyInstance } from 'fastify';

import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  getAdminPrincipal,
  requireAdmin,
  requireAdminPermission,
} from '../../plugins/admin.js';
import { AdminControlPlaneService } from '../../services/admin/control-plane.js';
import { AdminService } from '../../services/admin/index.js';
import {
  adminAuditQuerySchema,
  adminFeatureFlagParamsSchema,
  adminFeatureFlagSchema,
  adminRoleAssignmentSchema,
  adminSuspensionSchema,
  adminUserParamsSchema,
  adminUsersQuerySchema,
} from './schemas.js';

type RequestServerContext = {
  config: Partial<AppConfig>;
  db: Database;
};

const getServerContext = (server: unknown): RequestServerContext =>
  server as unknown as RequestServerContext;

const requireAdminContext = (request: {
  auth?: { user: { id: string; email: string; displayName: string | null } };
}) => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth;
};

export const registerAdminRoutes = (app: FastifyInstance): void => {
  app.get(
    '/v1/admin/session',
    { preHandler: requireAdmin },
    async (request) => {
      const auth = requireAdminContext(request);
      const principal = getAdminPrincipal(request);
      return {
        schemaVersion: 2 as const,
        admin: {
          id: auth.user.id,
          email: auth.user.email,
          displayName: auth.user.displayName,
          role: principal.role,
          permissions: principal.permissions,
          source: principal.source,
        },
      };
    },
  );

  app.get(
    '/v1/admin/dashboard',
    { preHandler: requireAdmin },
    async (request) =>
      new AdminService(getServerContext(request.server).db).getDashboard(),
  );

  app.get('/v1/admin/users', { preHandler: requireAdmin }, async (request) => {
    const { limit, offset, query, sort } = adminUsersQuerySchema.parse(
      request.query,
    );
    return new AdminService(getServerContext(request.server).db).listUsers({
      limit,
      offset,
      sort,
      ...(query === undefined ? {} : { query }),
    });
  });

  app.get(
    '/v1/admin/users/:userId',
    { preHandler: requireAdmin },
    async (request) => {
      const { userId } = adminUserParamsSchema.parse(request.params);
      return new AdminService(getServerContext(request.server).db).getUser(
        userId,
      );
    },
  );

  app.get(
    '/v1/admin/users/:userId/control',
    { preHandler: requireAdmin },
    async (request) => {
      const { userId } = adminUserParamsSchema.parse(request.params);
      return new AdminControlPlaneService(
        getServerContext(request.server).db,
      ).getAccountControl(userId);
    },
  );

  app.put(
    '/v1/admin/users/:userId/suspension',
    { preHandler: requireAdminPermission('admin.users.suspend') },
    async (request) => {
      const { userId } = adminUserParamsSchema.parse(request.params);
      const body = adminSuspensionSchema.parse(request.body);
      return new AdminControlPlaneService(
        getServerContext(request.server).db,
      ).setSuspension({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        userId,
        suspended: body.suspended,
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
      const { userId } = adminUserParamsSchema.parse(request.params);
      return new AdminControlPlaneService(
        getServerContext(request.server).db,
      ).revokeSessions({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        userId,
      });
    },
  );

  app.get(
    '/v1/admin/roles',
    { preHandler: requireAdminPermission('admin.rbac.manage') },
    async (request) =>
      new AdminControlPlaneService(
        getServerContext(request.server).db,
      ).listRoles(),
  );

  app.put(
    '/v1/admin/roles/:userId',
    { preHandler: requireAdminPermission('admin.rbac.manage') },
    async (request) => {
      const { userId } = adminUserParamsSchema.parse(request.params);
      const body = adminRoleAssignmentSchema.parse(request.body);
      return new AdminControlPlaneService(
        getServerContext(request.server).db,
      ).setRole({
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
      const query = adminAuditQuerySchema.parse(request.query);
      return new AdminControlPlaneService(
        getServerContext(request.server).db,
      ).listAudit(query);
    },
  );

  app.get(
    '/v1/admin/feature-flags',
    { preHandler: requireAdmin },
    async (request) =>
      new AdminControlPlaneService(
        getServerContext(request.server).db,
      ).listFeatureFlags(),
  );

  app.put(
    '/v1/admin/feature-flags/:key',
    { preHandler: requireAdminPermission('admin.feature_flags.write') },
    async (request) => {
      const { key } = adminFeatureFlagParamsSchema.parse(request.params);
      const body = adminFeatureFlagSchema.parse(request.body);
      return new AdminControlPlaneService(
        getServerContext(request.server).db,
      ).setFeatureFlag({
        actor: getAdminPrincipal(request),
        requestId: request.id,
        key,
        enabled: body.enabled,
        ...(body.description === undefined
          ? {}
          : { description: body.description }),
      });
    },
  );

  app.get('/v1/admin/ai', { preHandler: requireAdmin }, async (request) =>
    new AdminService(getServerContext(request.server).db).getAiOperations(),
  );

  app.get('/v1/admin/labs', { preHandler: requireAdmin }, async (request) =>
    new AdminService(getServerContext(request.server).db).getLabsOperations(),
  );

  app.get('/v1/admin/content', { preHandler: requireAdmin }, async (request) =>
    new AdminService(getServerContext(request.server).db).getContentUsage(),
  );

  app.get(
    '/v1/admin/knowledge',
    { preHandler: requireAdmin },
    async (request) =>
      new AdminService(
        getServerContext(request.server).db,
      ).getKnowledgeOperations(),
  );

  app.get('/v1/admin/privacy', { preHandler: requireAdmin }, async (request) =>
    new AdminService(
      getServerContext(request.server).db,
    ).getPrivacyOperations(),
  );

  app.get('/v1/admin/social', { preHandler: requireAdmin }, async (request) =>
    new AdminService(getServerContext(request.server).db).getSocialOperations(),
  );

  app.get(
    '/v1/admin/delivery-sync',
    { preHandler: requireAdmin },
    async (request) =>
      new AdminService(
        getServerContext(request.server).db,
      ).getDeliverySyncOperations(),
  );

  app.get(
    '/v1/admin/capabilities',
    { preHandler: requireAdmin },
    async (request) => {
      const config = getServerContext(request.server).config;
      return {
        schemaVersion: 1 as const,
        generatedAt: new Date().toISOString(),
        capabilities: {
          adminConsoleEnabled: config.ADMIN_CONSOLE_ENABLED === true,
          foodCacheEnabled: config.FOOD_CACHE_ENABLED === true,
          coachModelEnabled: config.COACH_MODEL_ENABLED === true,
          labInterpretationEnabled: config.LAB_INTERPRETATION_ENABLED === true,
          socialModerationEnforced:
            config.SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED === true,
          dataExportDeliveryEnabled:
            config.DATA_ACCESS_EXPORT_DELIVERY_ENABLED === true,
        },
      };
    },
  );
};