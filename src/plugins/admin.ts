import type { FastifyRequest } from 'fastify';

import type { AppConfig } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { requireAuth } from './auth.js';

type RequestServerWithConfig = {
  config: Partial<AppConfig>;
};

const normalizeEmail = (value: string): string => value.trim().toLowerCase();

export const isConfiguredAdminEmail = (
  email: string,
  allowedEmails: readonly string[],
): boolean => {
  const normalizedEmail = normalizeEmail(email);
  return allowedEmails.some(
    (allowedEmail) => normalizeEmail(allowedEmail) === normalizedEmail,
  );
};

export const requireAdmin = async (request: FastifyRequest): Promise<void> => {
  await requireAuth(request);

  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }

  const config = (request.server as unknown as RequestServerWithConfig).config;
  if (
    config.ADMIN_CONSOLE_ENABLED !== true ||
    !isConfiguredAdminEmail(
      request.auth.user.email,
      config.ADMIN_USER_EMAILS ?? [],
    )
  ) {
    throw new AppError(403, 'ADMIN_FORBIDDEN', 'Admin access is not allowed');
  }

  request.log.info(
    {
      adminUserId: request.auth.user.id,
      method: request.method,
      route: request.routeOptions.url,
      requestId: request.id,
    },
    'admin access',
  );
};
