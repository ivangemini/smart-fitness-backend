import Fastify, { type FastifyInstance } from 'fastify';

import { loadEnv, type AppConfig } from '../config/env.js';
import { registerAuthDecorators } from '../plugins/auth.js';
import { registerCors } from '../plugins/cors.js';
import { registerDatabase } from '../plugins/database.js';
import { registerErrorHandling } from '../plugins/errors.js';
import { createFastifyLoggerOptions } from '../plugins/logger.js';
import { registerHealthRoutes } from '../routes/health.js';
import { registerAuthRoutes } from '../routes/auth/index.js';
import { registerFoodRoutes } from '../routes/foods/index.js';
import { registerSyncRoutes } from '../routes/sync/index.js';

export type CreateAppOptions = {
  config?: Partial<AppConfig>;
};

export const createApp = (options: CreateAppOptions = {}): FastifyInstance => {
  const config = options.config ?? loadEnv();
  const app = Fastify({
    ...createFastifyLoggerOptions(config.LOG_LEVEL ?? 'info'),
    trustProxy: config.TRUST_PROXY ?? false,
  });

  app.decorate('config', config as AppConfig);
  registerDatabase(app, config as AppConfig);
  registerCors(app, { allowlist: config.CORS_ALLOWLIST ?? [] });
  registerErrorHandling(app);
  registerAuthDecorators();
  registerHealthRoutes(app, config.APP_VERSION ?? 'unknown');
  registerAuthRoutes(app);
  registerFoodRoutes(app);
  registerSyncRoutes(app);

  return app;
};
