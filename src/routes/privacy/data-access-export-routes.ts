import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { verifyPassword } from '../../lib/password.js';
import { normalizeDataAccessExportIdempotencyKey } from '../../privacy/data-access-export-audit.js';
import {
  recordPreparedDataAccessExport,
  type DataAccessExportAuditPersister,
} from '../../privacy/data-access-export-audit-integration.js';
import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_SURFACE_IDS,
  prepareDataAccessExport,
} from '../../privacy/data-access-export-preparation.js';
import { requireAuth } from '../../plugins/auth.js';
import { findUserById } from '../../repositories/auth.js';
import { DataAccessExportRequestRepository } from '../../repositories/data-access-export-request-repository.js';

type RequestWithDb = { db: Database };

export type DataAccessExportAttemptDecision = 'allowed' | 'rate_limited';

export type DataAccessExportAttemptGuard = (input: {
  userId: string;
  sessionId: string;
}) => Promise<DataAccessExportAttemptDecision>;

export type PreparedDataAccessExportConvergenceResult =
  | {
      status: 'available';
      artifactReference: string;
      expiresAt: string;
      replay: boolean;
    }
  | { status: 'blocked'; retryable: boolean };

export type PreparedDataAccessExportConvergence = (input: {
  userId: string;
  requestReference: string;
}) => Promise<PreparedDataAccessExportConvergenceResult>;

export type DataAccessExportRouteOptions = {
  consumeAttempt: DataAccessExportAttemptGuard;
  persistAudit?: DataAccessExportAuditPersister;
  convergePreparedExport?: PreparedDataAccessExportConvergence;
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

const getIdempotencyKey = (
  value: string | string[] | undefined,
): string | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new AppError(
      400,
      'DATA_EXPORT_IDEMPOTENCY_KEY_INVALID',
      'Invalid data export idempotency key',
    );
  }
  const normalized = normalizeDataAccessExportIdempotencyKey(value);
  if (!normalized) {
    throw new AppError(
      400,
      'DATA_EXPORT_IDEMPOTENCY_KEY_INVALID',
      'Invalid data export idempotency key',
    );
  }
  return normalized;
};

const verifyCurrentPassword = async (
  db: Database,
  input: { userId: string; password: string },
): Promise<boolean> => {
  const user = await findUserById(db, input.userId);
  if (!user || user.deletedAt) return false;
  return verifyPassword(user.passwordHash, input.password);
};

const persistAuditWithRepository = (
  repository: DataAccessExportRequestRepository,
): DataAccessExportAuditPersister =>
  async (metadata) => {
    const persisted = await repository.createOrReplay(metadata);
    if (persisted.status === 'conflict') return persisted;
    return {
      status: persisted.status,
      requestReference: persisted.row.requestReference,
    };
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
      const idempotencyKey = getIdempotencyKey(
        request.headers['idempotency-key'],
      );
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
      const exportRequest = {
        schemaVersion: body.schemaVersion,
        format: body.format,
        surfaceIds: body.surfaceIds,
      } as const;
      const result = await prepareDataAccessExport({
        userId: request.auth.user.id,
        password: body.password,
        request: exportRequest,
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

      const requestRepository = new DataAccessExportRequestRepository(db);
      const auditResult = await recordPreparedDataAccessExport({
        userId: request.auth.user.id,
        request: exportRequest,
        identityReverifiedAt: new Date(),
        idempotencyKey,
        persist:
          options.persistAudit ?? persistAuditWithRepository(requestRepository),
      });

      if (auditResult.status === 'conflict') {
        throw new AppError(
          409,
          'DATA_EXPORT_IDEMPOTENCY_CONFLICT',
          'Data export idempotency key was already used for a different request',
        );
      }
      if (auditResult.status === 'unavailable') {
        throw new AppError(
          503,
          'DATA_EXPORT_AUDIT_UNAVAILABLE',
          'Data export audit persistence is unavailable',
        );
      }

      if (!options.convergePreparedExport) {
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
      }

      let convergence: PreparedDataAccessExportConvergenceResult;
      try {
        convergence = await options.convergePreparedExport({
          userId: request.auth.user.id,
          requestReference: auditResult.requestReference,
        });
      } catch {
        throw new AppError(
          503,
          'DATA_EXPORT_GENERATION_UNAVAILABLE',
          'Data export generation is unavailable',
        );
      }

      if (convergence.status === 'blocked') {
        if (convergence.retryable) {
          throw new AppError(
            503,
            'DATA_EXPORT_GENERATION_UNAVAILABLE',
            'Data export generation is unavailable',
          );
        }
        throw new AppError(
          409,
          'DATA_EXPORT_GENERATION_BLOCKED',
          'Data export generation is blocked',
        );
      }

      return reply.code(200).send({
        dataExport: {
          schemaVersion: result.schemaVersion,
          format: result.format,
          status: 'available' as const,
          artifactReference: convergence.artifactReference,
          expiresAt: convergence.expiresAt,
          replayed: auditResult.replayed || convergence.replay,
          reusableAuthorization: result.reusableAuthorization,
          selectedSurfaceIds: result.selectedSurfaceIds,
        },
      });
    },
  );
};
