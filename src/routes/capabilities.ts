import type { FastifyInstance } from 'fastify';

import {
  appCapabilitiesResponseSchema,
  type AppCapabilities,
} from '../modules/capabilities/index.js';

export const registerCapabilityRoutes = (
  app: FastifyInstance,
  capabilities: AppCapabilities,
): void => {
  const response = appCapabilitiesResponseSchema.parse({ capabilities });

  app.get('/v1/capabilities', async () => response);
};
