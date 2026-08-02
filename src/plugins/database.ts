import type { FastifyInstance } from 'fastify';

import type { AppConfig } from '../config/env.js';
import { createDatabase } from '../db/client.js';

export const registerDatabase = (
  app: FastifyInstance,
  config: AppConfig,
): void => {
  const { pool, db } = createDatabase(config.DATABASE_URL);

  app.decorate('db', db);
  app.addHook('onClose', async () => {
    await pool.end();
  });
};
