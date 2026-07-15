import 'fastify';

import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/client.js';

declare module 'fastify' {
  interface FastifyInstance {
    config: AppConfig;
    db: Database;
  }
}
