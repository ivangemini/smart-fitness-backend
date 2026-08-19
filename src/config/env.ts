import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { APP_VERSION } from '../lib/version.js';
import {
  providerEnvSchema,
  validateProductionProviderEnv,
} from './provider-env.js';

const parseCsv = (value: unknown): string[] => {
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
};

const parseTrustProxy = (value: unknown): boolean | number | string[] => {
  if (value === undefined || value === null || value === '') return false;
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value !== 'string') return false;

  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  if (/^\d+$/.test(normalized)) return Number(normalized);
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
};

const parseBoolean = (value: unknown): boolean => {
  if (value === true || value === 'true' || value === '1' || value === 1) {
    return true;
  }
  if (
    value === false ||
    value === 'false' ||
    value === '0' ||
    value === 0 ||
    value === '' ||
    value === undefined ||
    value === null
  ) {
    return false;
  }
  if (typeof value === 'string') {
    return ['yes', 'y', 'on'].includes(value.trim().toLowerCase());
  }
  return Boolean(value);
};

const parseEnvFile = (
  filePath = join(process.cwd(), '.env'),
): NodeJS.ProcessEnv => {
  if (!existsSync(filePath)) return {};
  const entries: NodeJS.ProcessEnv = {};
  const content = readFileSync(filePath, 'utf8');

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const equalsIndex = trimmed.indexOf('=');
    if (equalsIndex <= 0) continue;
    const key = trimmed.slice(0, equalsIndex).trim();
    const rawValue = trimmed.slice(equalsIndex + 1).trim();
    entries[key] = rawValue.replace(/^['"]|['"]$/g, '');
  }
  return entries;
};

const emptyStringToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && !value.trim() ? undefined : value;

const optionalTrimmedString = z.preprocess(
  emptyStringToUndefined,
  z.string().trim().min(1).optional(),
);
const optionalUrl = z.preprocess(
  emptyStringToUndefined,
  z.string().url().optional(),
);

const baseEnvSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_URL: z.string().min(1),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  AUTH_ACCESS_TOKEN_SECRET: z.string().min(32),
  AUTH_REFRESH_TOKEN_SECRET: z.string().min(32),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60),
  AUTH_REFRESH_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 30),
  AUTH_ISSUER: z.string().min(1).default('smart-fitness-backend'),
  AUTH_AUDIENCE: z.string().min(1).default('smart-fitness-backend'),
  CORS_ALLOWLIST: z.preprocess(
    (value: unknown) => parseCsv(value),
    z.array(z.string().min(1)).default([]),
  ),
  ADMIN_CONSOLE_ENABLED: z.preprocess(
    (value: unknown) => parseBoolean(value),
    z.boolean().default(false),
  ),
  ADMIN_USER_EMAILS: z.preprocess(
    (value: unknown) => parseCsv(value).map((email) => email.toLowerCase()),
    z.array(z.string().email()).default([]),
  ),
  FATSECRET_CLIENT_ID: z.string().optional(),
  FATSECRET_CLIENT_SECRET: z.string().optional(),
  FATSECRET_SCOPE: z.string().default('basic'),
  FATSECRET_TOKEN_URL: z
    .string()
    .url()
    .default('https://oauth.fatsecret.com/connect/token'),
  FATSECRET_API_BASE_URL: z.string().optional(),
  OPEN_FOOD_FACTS_BASE_URL: z.string().url().optional(),
  OPEN_FOOD_FACTS_USER_AGENT: z.string().optional(),
  FOOD_PROVIDER_PRIMARY_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(1500),
  FOOD_CACHE_ENABLED: z.preprocess(
    (value: unknown) => parseBoolean(value),
    z.boolean().default(true),
  ),
  COACH_MODEL_ENABLED: z.preprocess(
    (value: unknown) => parseBoolean(value),
    z.boolean().default(false),
  ),
  COACH_MODEL_PROVIDER: z
    .enum(['openai_compatible'])
    .default('openai_compatible'),
  COACH_MODEL_BASE_URL: optionalUrl,
  COACH_MODEL_API_KEY: optionalTrimmedString,
  COACH_MODEL_DEFAULT_MODEL: optionalTrimmedString,
  COACH_NUTRITION_MODEL: optionalTrimmedString,
  COACH_STRENGTH_MODEL: optionalTrimmedString,
  COACH_COMBINED_MODEL: optionalTrimmedString,
  COACH_MODEL_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .max(120_000)
    .default(20_000),
  COACH_MODEL_MAX_OUTPUT_TOKENS: z.coerce
    .number()
    .int()
    .min(256)
    .max(8_192)
    .default(1_200),
  LAB_INTERPRETATION_ENABLED: z.preprocess(
    (value: unknown) => parseBoolean(value),
    z.boolean().default(false),
  ),
  SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED: z.preprocess(
    (value: unknown) => parseBoolean(value),
    z.boolean().default(false),
  ),
  SOCIAL_CONTENT_MODERATION_PROVIDER: z
    .enum(['openai_compatible'])
    .default('openai_compatible'),
  SOCIAL_CONTENT_MODERATION_BASE_URL: optionalUrl,
  SOCIAL_CONTENT_MODERATION_API_KEY: optionalTrimmedString,
  SOCIAL_CONTENT_MODERATION_MODEL: optionalTrimmedString,
  SOCIAL_CONTENT_MODERATION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .max(30_000)
    .default(8_000),
  SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS: z.coerce
    .number()
    .int()
    .min(1)
    .max(3)
    .default(2),
  DATA_ACCESS_EXPORT_DELIVERY_ENABLED: z.preprocess(
    (value: unknown) => parseBoolean(value),
    z.boolean().default(false),
  ),
  TRUST_PROXY: z.preprocess(
    (value: unknown) => parseTrustProxy(value),
    z
      .union([
        z.boolean(),
        z.number().int().nonnegative(),
        z.array(z.string().min(1)),
      ])
      .default(false),
  ),
});

const envSchema = baseEnvSchema
  .merge(providerEnvSchema)
  .superRefine((value, context) => {
    if (value.COACH_MODEL_ENABLED) {
      const requiredFields = [
        ['COACH_MODEL_BASE_URL', value.COACH_MODEL_BASE_URL],
        ['COACH_MODEL_API_KEY', value.COACH_MODEL_API_KEY],
        ['COACH_MODEL_DEFAULT_MODEL', value.COACH_MODEL_DEFAULT_MODEL],
      ] as const;
      for (const [field, fieldValue] of requiredFields) {
        if (!fieldValue?.trim()) {
          context.addIssue({
            code: 'custom',
            path: [field],
            message: `${field} is required when COACH_MODEL_ENABLED=true`,
          });
        }
      }
    }
    if (value.LAB_INTERPRETATION_ENABLED && !value.COACH_MODEL_ENABLED) {
      context.addIssue({
        code: 'custom',
        path: ['LAB_INTERPRETATION_ENABLED'],
        message:
          'LAB_INTERPRETATION_ENABLED requires COACH_MODEL_ENABLED=true and a configured structured model client',
      });
    }
    if (
      value.NODE_ENV === 'production' &&
      value.DATA_ACCESS_EXPORT_DELIVERY_ENABLED
    ) {
      context.addIssue({
        code: 'custom',
        path: ['DATA_ACCESS_EXPORT_DELIVERY_ENABLED'],
        message:
          'DATA_ACCESS_EXPORT_DELIVERY_ENABLED requires an explicitly approved production export-delivery composition',
      });
    }
    validateProductionProviderEnv(value, context);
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
    OPEN_FOOD_FACTS_BASE_URL:
      parsed.OPEN_FOOD_FACTS_BASE_URL?.trim() ||
      'https://world.openfoodfacts.org',
    OPEN_FOOD_FACTS_USER_AGENT:
      parsed.OPEN_FOOD_FACTS_USER_AGENT?.trim() ||
      `Peptonio - Backend - Version ${APP_VERSION}`,
    APP_VERSION,
  };
};
