import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { createPushDeviceRegistrationStore } from '../../modules/push-delivery/registration-store.js';
import { requireAuth } from '../../plugins/auth.js';
import {
  pushRegistrationBodySchema,
  pushRegistrationParamsSchema,
} from './schemas.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

export const registerPushRoutes = (app: FastifyInstance): void => {
  app.post(
    '/v1/push/registrations',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }

      const body = pushRegistrationBodySchema.parse(request.body);
      const registration = await createPushDeviceRegistrationStore(
        getDb(request.server),
      ).upsert({
        userId: request.auth.user.id,
        deviceId: request.auth.device.id,
        platform: body.platform,
        provider: body.provider,
        token: body.token,
      });

      return {
        registration: {
          deviceId: registration.deviceId,
          platform: registration.platform,
          provider: registration.provider,
        },
      };
    },
  );

  app.delete(
    '/v1/push/registrations/:deviceId',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }

      const { deviceId } = pushRegistrationParamsSchema.parse(request.params);
      await createPushDeviceRegistrationStore(getDb(request.server)).invalidate(
        request.auth.user.id,
        deviceId,
      );
      return reply.code(204).send();
    },
  );
};
