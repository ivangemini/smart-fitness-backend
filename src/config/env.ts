import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

const parseBoolean = (value: unknown): boolean => {
  if (value === true || value === 'true' || value === '1' || value === 1) {
    return true;
  }

  if (value === false || value === 'false' || value === '0' || value === 0 || value === '' || value === undefined || value === null) {
    return false;
  }

  if (typeof value === 'string') {
    return ['yes', 'y', 'on'].includes(value.trim().toLowerCase());
  }

  return Boolean(value);
};

const parseEnvFile = (filePath = join(process.cwd(), '.env')): NodeJS.ProcessEnv => {
  if (!existsSync(filePath)) {
    return {};
  }

  const entries: NodeJS.ProcessEnv = {};
  const content = readFileSync(filePath, 'utf8');

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const equalsIndex = trimmed.indexOf('=');
    if (equalsIndex <= 0) {
      continue;
    }

    const key = trimmed.slice(0, equalsIndex).trim();
    const rawValue = trimmed.slice(equalsIndex + 1).trim();
    entries[key] = rawValue.replace(/^['"]|['"]$/g, '');
  }

  return entries;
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
  OPEN_FOOD_FACTS_BASE_URL: z.string().url().optional(),
  OPEN_FOOD_FACTS_USER_AGENT: z.string().optional(),
  FOOD_PROVIDER_PRIMARY_TIMEOUT_MS: z.coerce.number().int().positive().default(1500),
  FOOD_CACHE_ENABLED: z.preprocess((value: unknown) => parseBoolean(value), z.boolean().default(true)),
  TRUST_PROXY: z.preprocess(
    (value: unknown) => parseTrustProxy(value),
    z.union([z.boolean(), z.number().int().nonnegative(), z.array(z.string().min(1))]).default(false),
  ),
});

export type LogLevel = z.infer<typeof envSchema>['LOG_LEVEL'];
export type AppEnv = z.infer<typeof envSchema> & {
  APP_VERSION: string;
  OPEN_FOOD_FACTS_BASE_URL: string;
  OPEN_FOOD_FACTS_USER_AGENT: string;
};
export type AppConfig = AppEnv & {
  CORS_ALLOWLIST?: string[];
  TRUST_PROXY?: boolean | number | string[];
};

export const loadEnv = (source?: NodeJS.ProcessEnv): AppEnv => {
  const envSource = source ?? { ...parseEnvFile(), ...process.env };
  const parsed = envSchema.parse(envSource);

  return {
    ...parsed,
    OPEN_FOOD_FACTS_BASE_URL: parsed.OPEN_FOOD_FACTS_BASE_URL?.trim() || 'https://world.openfoodfacts.org',
    OPEN_FOOD_FACTS_USER_AGENT: parsed.OPEN_FOOD_FACTS_USER_AGENT?.trim() || `Peptonio - Backend - Version ${APP_VERSION}`,
    APP_VERSION,
  };
};
