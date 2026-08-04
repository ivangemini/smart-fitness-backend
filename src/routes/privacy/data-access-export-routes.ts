import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { verifyPassword } from '../../lib/password.js';
import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_SURFACE_IDS,
  prepareDataAccessExport,
} from '../../privacy/data-access-export-preparation.js';
import { requireAuth } from '../../plugins/auth.js';
import { findUserById } from '../../repositories/auth.js';

type RequestWithDb = { db: Database };

export type DataAccessExportAttemptDecision = 'allowed' | 'rate_limited';

export type DataAccessExportAttemptGuard = (input: {
  userId: string;
  sessionId: string;
}) => Promise<DataAccessExportAttemptDecision>;

export type DataAccessExportRouteOptions = {
  consumeAttempt: DataAccessExportAttemptGuard;
};

const dataAccessExportBodySchema = z
  .object({
    schemaVersion: z.literal(DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION),
    format: z.literal('json_v1'),
    surfaceIds: z
      .array(z.enum(DATA_ACCESS_EXPORT_SURFACE_IDS))
      .min(1)
      .max(DATA_ACCESS_EXPORT_SURFACE_IDS.length),
    password: z.string().min(8).max(200),
  })
  .strict()
  .superRefine((value, context) => {
    const uniqueSurfaceIds = new Set(value.surfaceIds);
    if (uniqueSurfaceIds.size === value.surfaceIds.length) return;
    context.addIssue({
      code: 'custom',
      path: ['surfaceIds'],
      message: 'Data export surface IDs must be unique',
    });
  });

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const verifyCurrentPassword = async (
  db: Database,
  input: { userId: string; password: string },
): Promise<boolean> => {
  const user = await findUserById(db, input.userId);
  if (!user || user.deletedAt) return false;
  return verifyPassword(user.passwordHash, input.password);
};

export const registerDataAccessExportRoutes = (
  app: FastifyInstance,
  options: DataAccessExportRouteOptions,
): void => {
  app.post(
    '/v1/privacy/data-access/export/prepare',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }

      const body = dataAccessExportBodySchema.parse(request.body);
      let attemptDecision: DataAccessExportAttemptDecision;
      try {
        attemptDecision = await options.consumeAttempt({
          userId: request.auth.user.id,
          sessionId: request.auth.session.id,
        });
      } catch {
        throw new AppError(
          503,
          'DATA_EXPORT_RATE_LIMIT_UNAVAILABLE',
          'Data export request controls are unavailable',
        );
      }
      if (attemptDecision === 'rate_limited') {
        throw new AppError(
          429,
          'DATA_EXPORT_RATE_LIMITED',
          'Too many data export attempts',
        );
      }

      const db = getDb(request.server);
      const result = await prepareDataAccessExport({
        userId: request.auth.user.id,
        password: body.password,
        request: {
          schemaVersion: body.schemaVersion,
          format: body.format,
          surfaceIds: body.surfaceIds,
        },
        verifyCurrentPassword: (input) => verifyCurrentPassword(db, input),
      });

      if (result.status === 'rejected') {
        if (result.code === 'identity_reverification_failed') {
          throw new AppError(
            401,
            'AUTH_INVALID_CREDENTIALS',
            'Invalid email or password',
          );
        }
        if (result.code === 'identity_reverification_unavailable') {
          throw new AppError(
            503,
            'DATA_EXPORT_IDENTITY_REVERIFICATION_UNAVAILABLE',
            'Data export identity verification is unavailable',
          );
        }
        throw new AppError(
          400,
          'DATA_EXPORT_REQUEST_INVALID',
          'Invalid data export request',
        );
      }

      return reply.code(409).send({
        dataExport: {
          schemaVersion: result.schemaVersion,
          format: result.format,
          status: 'blocked' as const,
          code: 'DATA_EXPORT_NOT_AVAILABLE' as const,
          retryable: false,
          reusableAuthorization: result.reusableAuthorization,
          selectedSurfaceIds: result.selectedSurfaceIds,
        },
      });
    },
  );
};
