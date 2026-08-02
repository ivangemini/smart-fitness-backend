import type { FastifyRequest } from 'fastify';

import type { Database } from '../db/client.js';
import { loadAuthSettings } from '../lib/auth-settings.js';
import { AppError } from '../lib/errors.js';
import {
  createAuthService,
  type AuthContext as ServiceAuthContext,
} from '../services/auth/index.js';

type AuthContext = ServiceAuthContext;

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

type RequestWithDb = { db: Database };

const extractBearerToken = (authorization: string | undefined): string => {
  if (!authorization) {
    throw new AppError(
      401,
      'AUTH_MISSING_TOKEN',
      'Missing authorization token',
    );
  }

  const [scheme, token] = authorization.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new AppError(
      401,
      'AUTH_INVALID_TOKEN',
      'Invalid authorization header',
    );
  }

  return token;
};

export const requireAuth = async (request: FastifyRequest): Promise<void> => {
  const accessToken = extractBearerToken(request.headers.authorization);
  const db = (request.server as unknown as RequestWithDb).db;
  const auth = createAuthService(db, loadAuthSettings());
  request.auth = await auth.authenticate(accessToken);
};

export const registerAuthDecorators = (): void => {
  // module augmentation only
};
