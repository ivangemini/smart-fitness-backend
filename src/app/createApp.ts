import Fastify, { type FastifyInstance } from 'fastify';

import { loadEnv, type AppConfig } from '../config/env.js';
import { createFastifyLoggerOptions } from '../plugins/logger.js';
import { registerDatabase } from '../plugins/database.js';
import { registerHealthRoutes } from '../routes/health.js';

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
  registerHealthRoutes(app, config.APP_VERSION);

  return app;
};
