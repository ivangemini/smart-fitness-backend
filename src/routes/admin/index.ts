import type { FastifyInstance } from 'fastify';

import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { getAdminPrincipal, requireAdmin } from '../../plugins/admin.js';
import { AdminService } from '../../services/admin/index.js';
import {
  adminContentQuerySchema,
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
      const admin = getAdminPrincipal(request);
      return {
        schemaVersion: 2 as const,
        admin: {
          id: auth.user.id,
          email: auth.user.email,
          displayName: auth.user.displayName,
          role: admin.role,
          permissions: [...admin.permissions],
          source: admin.source,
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
    const { activity, limit, offset, query, sort } =
      adminUsersQuerySchema.parse(request.query);
    return new AdminService(getServerContext(request.server).db).listUsers({
      activity,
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

  app.get('/v1/admin/ai', { preHandler: requireAdmin }, async (request) =>
    new AdminService(getServerContext(request.server).db).getAiOperations(),
  );

  app.get('/v1/admin/labs', { preHandler: requireAdmin }, async (request) =>
    new AdminService(getServerContext(request.server).db).getLabsOperations(),
  );

  app.get(
    '/v1/admin/content',
    { preHandler: requireAdmin },
    async (request) => {
      const {
        catalogKind,
        catalogLimit,
        catalogOffset,
        catalogQuery,
        catalogSort,
      } = adminContentQuerySchema.parse(request.query);
      return new AdminService(
        getServerContext(request.server).db,
      ).getContentUsage({
        catalogKind,
        catalogLimit,
        catalogOffset,
        catalogSort,
        ...(catalogQuery === undefined ? {} : { catalogQuery }),
      });
    },
  );

  app.get('/v1/admin/product', { preHandler: requireAdmin }, async (request) =>
    new AdminService(getServerContext(request.server).db).getProductAnalytics(),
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
