import pino, { type Logger } from 'pino';

import type { LogLevel } from '../config/env.js';

export const createLogger = (level: LogLevel): Logger =>
  pino({
    level,
  });
