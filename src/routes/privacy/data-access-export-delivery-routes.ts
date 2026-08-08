import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { AppError } from '../../lib/errors.js';
import type { DataAccessExportDeliveryRuntimeService } from '../../privacy/data-access-export-delivery-runtime.js';
import { requireAuth } from '../../plugins/auth.js';

const ARTIFACT_REFERENCE_PATTERN =
  '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
const DOWNLOAD_GRANT_TOKEN_PATTERN = '^[A-Za-z0-9_-]{43}$';

const errorResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['error'],
  properties: {
    error: { type: 'string' },
  },
} as const;

const paramsSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['artifactReference'],
  properties: {
    artifactReference: {
      type: 'string',
      pattern: ARTIFACT_REFERENCE_PATTERN,
    },
  },
} as const;

const statusResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'artifactReference',
    'state',
    'createdAt',
    'expiresAt',
    'availableAt',
    'revokedAt',
    'failedAt',
    'deletedAt',
    'downloadAvailable',
  ],
  properties: {
    schemaVersion: { type: 'integer', const: 1 },
    artifactReference: { type: 'string' },
    state: {
      type: 'string',
      enum: ['pending_storage', 'available', 'revoked', 'failed', 'deleted'],
    },
    createdAt: { type: 'string' },
    expiresAt: { type: 'string' },
    availableAt: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    revokedAt: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    failedAt: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    deletedAt: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    downloadAvailable: { type: 'boolean' },
  },
} as const;

const grantResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['artifactReference', 'grantToken', 'expiresAt'],
  properties: {
    artifactReference: { type: 'string' },
    grantToken: { type: 'string', pattern: DOWNLOAD_GRANT_TOKEN_PATTERN },
    expiresAt: { type: 'string' },
  },
} as const;

const downloadBodySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['grantToken'],
  properties: {
    grantToken: {
      type: 'string',
      pattern: DOWNLOAD_GRANT_TOKEN_PATTERN,
    },
  },
} as const;

export type DataAccessExportDeliveryRuntimeApi = Pick<
  DataAccessExportDeliveryRuntimeService,
  'getStatus' | 'issueGrant' | 'download'
>;

export type DataAccessExportDeliveryAuthGuard = typeof requireAuth;

const noStore = (reply: FastifyReply): void => {
  reply.header('cache-control', 'no-store');
  reply.header('pragma', 'no-cache');
};

const getAuthenticatedUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

export const registerDataAccessExportDeliveryRoutes = (
  app: FastifyInstance,
  runtime: DataAccessExportDeliveryRuntimeApi,
  authenticate: DataAccessExportDeliveryAuthGuard = requireAuth,
): void => {
  app.get<{ Params: { artifactReference: string } }>(
    '/v1/privacy/data-access/export/:artifactReference/status',
    {
      preHandler: authenticate,
      schema: {
        params: paramsSchema,
        response: {
          200: statusResponseSchema,
          404: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      noStore(reply);
      const result = await runtime.getStatus(
        getAuthenticatedUserId(request),
        request.params.artifactReference,
      );
      if (result.status === 'not_found') {
        return reply
          .code(404)
          .send({ error: 'DATA_EXPORT_ARTIFACT_NOT_FOUND' });
      }
      if (result.status === 'unavailable') {
        return reply
          .code(503)
          .send({ error: 'DATA_EXPORT_STATUS_UNAVAILABLE' });
      }
      return reply.code(200).send(result.value);
    },
  );

  app.post<{ Params: { artifactReference: string } }>(
    '/v1/privacy/data-access/export/:artifactReference/grants',
    {
      preHandler: authenticate,
      schema: {
        params: paramsSchema,
        response: {
          201: grantResponseSchema,
          404: errorResponseSchema,
          409: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      noStore(reply);
      const result = await runtime.issueGrant(
        getAuthenticatedUserId(request),
        request.params.artifactReference,
      );
      if (result.status === 'not_found') {
        return reply
          .code(404)
          .send({ error: 'DATA_EXPORT_ARTIFACT_NOT_FOUND' });
      }
      if (result.status === 'unavailable') {
        return reply
          .code(409)
          .send({ error: 'DATA_EXPORT_ARTIFACT_NOT_AVAILABLE' });
      }
      return reply.code(201).send({
        artifactReference: result.artifactReference,
        grantToken: result.token,
        expiresAt: result.expiresAt,
      });
    },
  );

  app.post<{
    Params: { artifactReference: string };
    Body: { grantToken: string };
  }>(
    '/v1/privacy/data-access/export/:artifactReference/download',
    {
      preHandler: authenticate,
      schema: {
        params: paramsSchema,
        body: downloadBodySchema,
        response: {
          403: errorResponseSchema,
          404: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      noStore(reply);
      const result = await runtime.download(
        getAuthenticatedUserId(request),
        request.params.artifactReference,
        request.body.grantToken,
      );
      if (result.status === 'not_found') {
        return reply
          .code(404)
          .send({ error: 'DATA_EXPORT_ARTIFACT_NOT_FOUND' });
      }
      if (result.status === 'not_authorized') {
        return reply
          .code(403)
          .send({ error: 'DATA_EXPORT_DOWNLOAD_NOT_AUTHORIZED' });
      }
      if (result.status === 'unavailable') {
        return reply
          .code(503)
          .send({ error: 'DATA_EXPORT_DELIVERY_UNAVAILABLE' });
      }

      reply.header(
        'content-disposition',
        `attachment; filename="${result.filename}"`,
      );
      reply.header('content-type', result.mediaType);
      reply.header('content-length', String(result.byteLength));
      return reply.code(200).send(result.body);
    },
  );
};
