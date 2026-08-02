import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import { requireAuth } from '../../plugins/auth.js';

type RequestWithDb = { db: Database };

const sessionParamsSchema = z.object({
  sessionId: z.string().uuid(),
});

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireRequestAuth = (request: {
  auth?: {
    user: { id: string };
    session: { id: string };
  };
}) => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth;
};

export const registerSessionRoutes = (app: FastifyInstance): void => {
  app.get('/v1/auth/sessions', { preHandler: requireAuth }, async (request) => {
    const auth = requireRequestAuth(request);
    const records = await createRepositoryLayer(getDb(request.server)).sessions.listActiveForUser(
      auth.user.id,
    );

    return {
      sessions: records.map((record) => ({
        id: record.id,
        deviceId: record.deviceId,
        deviceName: record.deviceName,
        platform: record.platform,
        appVersion: record.appVersion,
        lastSeenAt: record.lastSeenAt,
        expiresAt: record.expiresAt,
        createdAt: record.createdAt,
        isCurrent: record.id === auth.session.id,
      })),
    };
  });

  app.delete(
    '/v1/auth/sessions/:sessionId',
    { preHandler: requireAuth },
    async (request) => {
      const auth = requireRequestAuth(request);
      const { sessionId } = sessionParamsSchema.parse(request.params);
      if (sessionId === auth.session.id) {
        throw new AppError(
          400,
          'AUTH_CURRENT_SESSION_REQUIRES_LOGOUT',
          'Use logout to end the current session',
        );
      }

      const repository = createRepositoryLayer(getDb(request.server)).sessions;
      const target = await repository.getSession(sessionId);
      if (!target || target.userId !== auth.user.id || target.deletedAt) {
        throw new AppError(404, 'AUTH_SESSION_NOT_FOUND', 'Session not found');
      }

      await repository.revokeSession(sessionId);
      return { success: true };
    },
  );

  app.post(
    '/v1/auth/sessions/revoke-others',
    { preHandler: requireAuth },
    async (request) => {
      const auth = requireRequestAuth(request);
      const revokedCount = await createRepositoryLayer(
        getDb(request.server),
      ).sessions.revokeOtherSessions(auth.user.id, auth.session.id);
      return { success: true, revokedCount };
    },
  );
};
