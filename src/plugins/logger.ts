import type { FastifyServerOptions } from 'fastify';

import type { LogLevel } from '../config/env.js';

export const createFastifyLoggerOptions = (
  level: LogLevel,
): Pick<FastifyServerOptions, 'logger'> => ({
  logger: {
    level,
  },
});
