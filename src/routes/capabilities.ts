import type { FastifyInstance } from 'fastify';

import { AppError } from '../lib/errors.js';
import {
  appCapabilitiesResponseSchema,
  type AppCapabilities,
} from '../modules/capabilities/index.js';
import { requireAuth } from '../plugins/auth.js';

export const registerCapabilityRoutes = (
  app: FastifyInstance,
  capabilities: AppCapabilities,
): void => {
  const response = appCapabilitiesResponseSchema.parse({ capabilities });

  app.get(
    '/v1/capabilities',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      return response;
    },
  );
};
