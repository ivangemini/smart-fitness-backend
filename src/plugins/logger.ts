import type { FastifyServerOptions } from 'fastify';

import type { LogLevel } from '../config/env.js';

export const LOG_REDACTION_CENSOR = '[REDACTED]';

export const LOG_REDACTION_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["set-cookie"]',
  'req.body',
  'request.headers.authorization',
  'request.headers.cookie',
  'request.headers["set-cookie"]',
  'request.body',
  'res.headers["set-cookie"]',
  'res.body',
  'response.headers["set-cookie"]',
  'response.body',
  'authorization',
  'cookie',
  'password',
  'passwordHash',
  'accessToken',
  'refreshToken',
  'token',
  'tokenHash',
  'apiKey',
  'providerApiKey',
  '*.password',
  '*.passwordHash',
  '*.accessToken',
  '*.refreshToken',
  '*.token',
  '*.tokenHash',
  '*.apiKey',
  '*.providerApiKey',
] as const;

export const createFastifyLoggerOptions = (
  level: LogLevel,
): Pick<FastifyServerOptions, 'logger'> => ({
  logger: {
    level,
    redact: {
      paths: [...LOG_REDACTION_PATHS],
      censor: LOG_REDACTION_CENSOR,
    },
  },
});
