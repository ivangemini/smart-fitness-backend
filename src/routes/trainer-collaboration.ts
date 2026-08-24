import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import type { Database } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { repositoryErrorToAppError } from '../lib/repository-errors.js';
import { requireAuth } from '../plugins/auth.js';
import { createTrainerCollaborationC3Service } from '../services/trainer-collaboration/c3.js';
import {
  createTrainerCollaborationService,
  TRAINER_READ_SCOPES,
  TrainerCollaborationServiceError,
} from '../services/trainer-collaboration/index.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: FastifyRequest): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const invitationBodySchema = z
  .object({
    trainerUserId: z.string().uuid(),
    scopes: z
      .array(z.enum(TRAINER_READ_SCOPES))
      .min(1)
      .max(TRAINER_READ_SCOPES.length),
  })
  .strict();

const relationshipParamsSchema = z
  .object({ relationshipId: z.string().uuid() })
  .strict();

const evidenceParamsSchema = z
  .object({
    relationshipId: z.string().uuid(),
    scope: z.enum(TRAINER_READ_SCOPES),
  })
  .strict();

const commentBodySchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
    idempotencyKey: z.string().trim().min(1).max(128),
  })
  .strict();

const mapTrainerError = (error: unknown): AppError | null => {
  if (!(error instanceof TrainerCollaborationServiceError)) return null;
  if (error.code === 'TRAINER_INVITATION_INVALID') {
    return new AppError(400, error.code, 'Invalid trainer invitation');
  }
  if (error.code === 'TRAINER_INVITATION_ALREADY_OPEN') {
    return new AppError(409, error.code, 'Trainer relationship already exists');
  }
  if (error.code === 'TRAINER_SCOPE_NOT_AUTHORIZED') {
    return new AppError(403, error.code, 'Trainer scope is not authorized');
  }
  return new AppError(404, error.code, 'Trainer relationship was not found');
};

const rethrowTrainerError = (error: unknown): never => {
  const trainerError = mapTrainerError(error);
  if (trainerError) throw trainerError;
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;
  throw error;
};

export const registerTrainerCollaborationRoutes = (
  app: FastifyInstance,
): void => {
  app.get(
    '/v1/trainer/capabilities',
    { preHandler: requireAuth },
    async (request) => {
      requireUserId(request);
      return {
        capabilities: {
          schemaVersion: 1,
          relationshipLifecycle: ['invited', 'active', 'revoked'] as const,
          readScopes: TRAINER_READ_SCOPES,
          privateFitnessReadsEnabled: true,
          humanCommentsEnabled: true,
          directFitnessMutationEnabled: false,
        },
      };
    },
  );

  app.get(
    '/v1/trainer/relationships',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      try {
        return {
          relationships: await createTrainerCollaborationService(
            getDb(request.server),
          ).listRelationships(userId),
        };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );

  app.post(
    '/v1/trainer/invitations',
    { preHandler: requireAuth },
    async (request) => {
      const clientUserId = requireUserId(request);
      const body = invitationBodySchema.parse(request.body);
      try {
        const relationship = await createTrainerCollaborationService(
          getDb(request.server),
        ).createInvitation({
          clientUserId,
          trainerUserId: body.trainerUserId,
          scopes: body.scopes,
        });
        return { relationship };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );

  app.post(
    '/v1/trainer/invitations/:relationshipId/accept',
    { preHandler: requireAuth },
    async (request) => {
      const trainerUserId = requireUserId(request);
      const params = relationshipParamsSchema.parse(request.params);
      try {
        const relationship = await createTrainerCollaborationService(
          getDb(request.server),
        ).acceptInvitation({
          relationshipId: params.relationshipId,
          trainerUserId,
        });
        return { relationship };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );

  app.post(
    '/v1/trainer/relationships/:relationshipId/revoke',
    { preHandler: requireAuth },
    async (request) => {
      const actorUserId = requireUserId(request);
      const params = relationshipParamsSchema.parse(request.params);
      try {
        const relationship = await createTrainerCollaborationService(
          getDb(request.server),
        ).revokeRelationship({
          relationshipId: params.relationshipId,
          actorUserId,
        });
        return { relationship };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );

  app.get(
    '/v1/trainer/relationships/:relationshipId/evidence/:scope',
    { preHandler: requireAuth },
    async (request) => {
      const trainerUserId = requireUserId(request);
      const params = evidenceParamsSchema.parse(request.params);
      try {
        return {
          evidence: await createTrainerCollaborationC3Service(
            getDb(request.server),
          ).loadEvidence({
            relationshipId: params.relationshipId,
            trainerUserId,
            scope: params.scope,
          }),
        };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );

  app.get(
    '/v1/trainer/relationships/:relationshipId/comments',
    { preHandler: requireAuth },
    async (request) => {
      const actorUserId = requireUserId(request);
      const params = relationshipParamsSchema.parse(request.params);
      try {
        return {
          comments: await createTrainerCollaborationC3Service(
            getDb(request.server),
          ).listComments({
            relationshipId: params.relationshipId,
            actorUserId,
          }),
        };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );

  app.post(
    '/v1/trainer/relationships/:relationshipId/comments',
    { preHandler: requireAuth },
    async (request) => {
      const trainerUserId = requireUserId(request);
      const params = relationshipParamsSchema.parse(request.params);
      const body = commentBodySchema.parse(request.body);
      try {
        return {
          comment: await createTrainerCollaborationC3Service(
            getDb(request.server),
          ).createComment({
            relationshipId: params.relationshipId,
            trainerUserId,
            body: body.body,
            idempotencyKey: body.idempotencyKey,
          }),
        };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );
};
