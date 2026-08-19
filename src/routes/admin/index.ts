import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { requireAdmin } from '../../plugins/admin.js';
import { AdminService } from '../../services/admin/index.js';
import { adminUserParamsSchema, adminUsersQuerySchema } from './schemas.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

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
      return {
        schemaVersion: 1 as const,
        admin: {
          id: auth.user.id,
          email: auth.user.email,
          displayName: auth.user.displayName,
          role: 'admin' as const,
        },
      };
    },
  );

  app.get(
    '/v1/admin/dashboard',
    { preHandler: requireAdmin },
    async (request) => new AdminService(getDb(request.server)).getDashboard(),
  );

  app.get('/v1/admin/users', { preHandler: requireAdmin }, async (request) => {
    const query = adminUsersQuerySchema.parse(request.query);
    return new AdminService(getDb(request.server)).listUsers(query);
  });

  app.get(
    '/v1/admin/users/:userId',
    { preHandler: requireAdmin },
    async (request) => {
      const { userId } = adminUserParamsSchema.parse(request.params);
      return new AdminService(getDb(request.server)).getUser(userId);
    },
  );
};