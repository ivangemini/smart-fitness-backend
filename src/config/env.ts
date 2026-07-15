import { z } from 'zod';

import { APP_VERSION } from '../lib/version.js';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_URL: z.string().min(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type LogLevel = z.infer<typeof envSchema>['LOG_LEVEL'];
export type AppEnv = z.infer<typeof envSchema> & {
  APP_VERSION: string;
};
export type AppConfig = AppEnv;

export const loadEnv = (source: NodeJS.ProcessEnv = process.env): AppEnv => {
  const parsed = envSchema.parse(source);

  return {
    ...parsed,
    APP_VERSION,
  };
};
