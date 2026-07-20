import { z } from 'zod';

import { APP_VERSION } from '../lib/version.js';

const parseCsv = (value: unknown): string[] => {
  if (typeof value !== 'string') {
    return [];
  }

  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
};

const parseTrustProxy = (value: unknown): boolean | number | string[] => {
  if (value === undefined || value === null || value === '') {
    return false;
  }

  if (typeof value === 'boolean' || typeof value === 'number') {
    return value;
  }

  if (typeof value !== 'string') {
    return false;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }

  if (normalized === 'false') {
    return false;
  }

  if (/^\d+$/.test(normalized)) {
    return Number(normalized);
  }

  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
};

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_URL: z.string().min(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  AUTH_ACCESS_TOKEN_SECRET: z.string().min(32),
  AUTH_REFRESH_TOKEN_SECRET: z.string().min(32),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(15 * 60),
  AUTH_REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 24 * 30),
  AUTH_ISSUER: z.string().min(1).default('smart-fitness-backend'),
  AUTH_AUDIENCE: z.string().min(1).default('smart-fitness-backend'),
  CORS_ALLOWLIST: z.preprocess((value: unknown) => parseCsv(value), z.array(z.string().min(1)).default([])),
  FATSECRET_CLIENT_ID: z.string().optional(),
  FATSECRET_CLIENT_SECRET: z.string().optional(),
  FATSECRET_SCOPE: z.string().default('basic'),
  FATSECRET_TOKEN_URL: z.string().url().default('https://oauth.fatsecret.com/connect/token'),
  FATSECRET_API_BASE_URL: z.string().optional(),
  TRUST_PROXY: z.preprocess(
    (value: unknown) => parseTrustProxy(value),
    z.union([z.boolean(), z.number().int().nonnegative(), z.array(z.string().min(1))]).default(false),
  ),
});

export type LogLevel = z.infer<typeof envSchema>['LOG_LEVEL'];
export type AppEnv = z.infer<typeof envSchema> & {
  APP_VERSION: string;
};
export type AppConfig = AppEnv & {
  CORS_ALLOWLIST?: string[];
  TRUST_PROXY?: boolean | number | string[];
};

export const loadEnv = (source: NodeJS.ProcessEnv = process.env): AppEnv => {
  const parsed = envSchema.parse(source);

  return {
    ...parsed,
    APP_VERSION,
  };
};
