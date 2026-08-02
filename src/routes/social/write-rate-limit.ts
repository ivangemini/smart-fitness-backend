import type {
  FastifyReply,
  FastifyRequest,
  preHandlerHookHandler,
} from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  createSocialWriteRateLimitService,
  SocialWriteRateLimitServiceError,
  type SocialWriteRateLimitAction,
} from '../../services/social-write-rate-limit/index.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const rethrowRateLimitError = (
  error: unknown,
  reply: FastifyReply,
): never => {
  if (error instanceof SocialWriteRateLimitServiceError) {
    reply.header('Retry-After', String(error.retryAfterSeconds));
    throw new AppError(429, error.code, 'Too many social write requests', {
      retryAfterSeconds: error.retryAfterSeconds,
    });
  }
  throw error;
};

export const createSocialWriteRateLimitPreHandler = (
  action: SocialWriteRateLimitAction,
): preHandlerHookHandler =>
  async (request, reply) => {
    const userId = requireUserId(request);
    try {
      await createSocialWriteRateLimitService(getDb(request.server)).consume(
        userId,
        action,
      );
    } catch (error) {
      return rethrowRateLimitError(error, reply);
    }
  };
