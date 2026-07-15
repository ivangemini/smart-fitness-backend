import Fastify, { type FastifyInstance } from 'fastify';

import { loadEnv, type AppConfig } from '../config/env.js';
import { createFastifyLoggerOptions } from '../plugins/logger.js';
import { registerDatabase } from '../plugins/database.js';
import { registerErrorHandling } from '../plugins/errors.js';
import { registerAuthDecorators } from '../plugins/auth.js';
import { registerHealthRoutes } from '../routes/health.js';
import { registerAuthRoutes } from '../routes/auth/index.js';
import { registerSyncRoutes } from '../routes/sync/index.js';

export type CreateAppOptions = {
  config?: AppConfig;
};

export const createApp = (options: CreateAppOptions = {}): FastifyInstance => {
  const config = options.config ?? loadEnv();
  const app = Fastify({
    ...createFastifyLoggerOptions(config.LOG_LEVEL),
  });

  app.decorate('config', config);
  registerDatabase(app, config);
  registerErrorHandling(app);
  registerAuthDecorators();
  registerHealthRoutes(app, config.APP_VERSION);
  registerAuthRoutes(app);
  registerSyncRoutes(app);

  return app;
};
