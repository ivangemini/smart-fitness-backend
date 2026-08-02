import { z } from 'zod';

import { AppError } from './errors.js';

const authSettingsSchema = z.object({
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
});

export type AuthSettings = {
  accessTokenSecret: string;
  refreshTokenSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  issuer: string;
  audience: string;
};

export const loadAuthSettings = (
  source: NodeJS.ProcessEnv = process.env,
): AuthSettings => {
  const result = authSettingsSchema.safeParse(source);
  if (!result.success) {
    throw new AppError(
      500,
      'AUTH_CONFIGURATION_ERROR',
      'Auth configuration is missing or invalid',
      result.error.issues,
    );
  }

  return {
    accessTokenSecret: result.data.AUTH_ACCESS_TOKEN_SECRET,
    refreshTokenSecret: result.data.AUTH_REFRESH_TOKEN_SECRET,
    accessTokenTtlSeconds: result.data.AUTH_ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlSeconds: result.data.AUTH_REFRESH_TOKEN_TTL_SECONDS,
    issuer: result.data.AUTH_ISSUER,
    audience: result.data.AUTH_AUDIENCE,
  };
};
