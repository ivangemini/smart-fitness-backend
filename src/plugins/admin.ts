import type { FastifyRequest } from 'fastify';

import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import {
  hasAdminPermission,
  isBootstrapAdminEmail,
  resolveAdminPrincipal,
  type AdminPermission,
  type AdminPrincipal,
} from '../services/admin/access-control.js';
import { requireAuth } from './auth.js';

declare module 'fastify' {
  interface FastifyRequest {
    admin?: AdminPrincipal;
  }
}

type RequestServerContext = {
  config: Partial<AppConfig>;
  db: Database;
};

export const isConfiguredAdminEmail = isBootstrapAdminEmail;

const requireResolvedAdmin = (request: FastifyRequest): AdminPrincipal => {
  if (!request.admin) {
    throw new AppError(403, 'ADMIN_FORBIDDEN', 'Admin access is not allowed');
  }
  return request.admin;
};

export const requireAdmin = async (request: FastifyRequest): Promise<void> => {
  await requireAuth(request);

  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }

  const server = request.server as unknown as RequestServerContext;
  if (server.config.ADMIN_CONSOLE_ENABLED !== true) {
    throw new AppError(403, 'ADMIN_FORBIDDEN', 'Admin access is not allowed');
  }

  const principal = await resolveAdminPrincipal(server.db, {
    userId: request.auth.user.id,
    email: request.auth.user.email,
    bootstrapEmails: server.config.ADMIN_USER_EMAILS ?? [],
  });
  if (!principal) {
    throw new AppError(403, 'ADMIN_FORBIDDEN', 'Admin access is not allowed');
  }

  request.admin = principal;
  request.log.info(
    {
      adminUserId: principal.userId,
      adminRole: principal.role,
      adminSource: principal.source,
      method: request.method,
      route: request.routeOptions.url,
      requestId: request.id,
    },
    'admin access',
  );
};

export const requireAdminPermission =
  (permission: AdminPermission) =>
  async (request: FastifyRequest): Promise<void> => {
    await requireAdmin(request);
    const principal = requireResolvedAdmin(request);
    if (!hasAdminPermission(principal, permission)) {
      throw new AppError(
        403,
        'ADMIN_PERMISSION_DENIED',
        'Admin permission is not allowed',
      );
    }
  };

export const getAdminPrincipal = (request: FastifyRequest): AdminPrincipal =>
  requireResolvedAdmin(request);
