import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import type { Database } from '../db/client.js';
import { AppError } from '../lib/errors.js';
import { repositoryErrorToAppError } from '../lib/repository-errors.js';
import { requireAuth } from '../plugins/auth.js';
import { createTrainerCollaborationC3Service } from '../services/trainer-collaboration/c3.js';
import {
  createTrainerCollaborationC4Service,
  TRAINER_PROPOSAL_TYPE,
} from '../services/trainer-collaboration/c4.js';
import { createTrainerCollaborationC5Service } from '../services/trainer-collaboration/c5.js';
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

const proposalParamsSchema = z
  .object({
    relationshipId: z.string().uuid(),
    proposalId: z.string().uuid(),
  })
  .strict();

const commentBodySchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
    idempotencyKey: z.string().trim().min(1).max(128),
  })
  .strict();

const workoutTemplateMetadataPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    goal: z.string().trim().min(1).max(160).optional(),
    difficulty: z.string().trim().min(1).max(32).optional(),
    durationWeeks: z.number().int().min(1).max(104).optional(),
    cadencePerWeek: z.number().int().min(1).max(14).optional(),
  })
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, {
    message: 'At least one proposal field is required',
  });

const proposalBodySchema = z
  .object({
    proposalType: z.literal(TRAINER_PROPOSAL_TYPE),
    targetId: z.string().uuid(),
    patch: workoutTemplateMetadataPatchSchema,
    message: z.string().trim().min(1).max(2000).nullable().optional(),
    idempotencyKey: z.string().trim().min(1).max(128),
  })
  .strict();

const mapTrainerError = (error: unknown): AppError | null => {
  if (!(error instanceof TrainerCollaborationServiceError)) return null;
  if (
    error.code === 'TRAINER_INVITATION_INVALID' ||
    error.code === 'TRAINER_PROPOSAL_INVALID'
  ) {
    return new AppError(
      400,
      error.code,
      'Invalid trainer collaboration request',
    );
  }
  if (error.code === 'TRAINER_INVITATION_ALREADY_OPEN') {
    return new AppError(409, error.code, 'Trainer relationship already exists');
  }
  if (error.code === 'TRAINER_SCOPE_NOT_AUTHORIZED') {
    return new AppError(403, error.code, 'Trainer scope is not authorized');
  }
  if (
    error.code === 'TRAINER_PROPOSAL_STALE' ||
    error.code === 'TRAINER_PROPOSAL_TERMINAL'
  ) {
    return new AppError(409, error.code, error.message);
  }
  if (
    error.code === 'TRAINER_PROPOSAL_NOT_FOUND' ||
    error.code === 'TRAINER_PROPOSAL_TARGET_NOT_FOUND'
  ) {
    return new AppError(404, error.code, 'Trainer proposal was not found');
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
          proposalsEnabled: true,
          proposalTypes: [TRAINER_PROPOSAL_TYPE] as const,
          proposalApplyEnabled: true,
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

  app.get(
    '/v1/trainer/relationships/:relationshipId/proposals',
    { preHandler: requireAuth },
    async (request) => {
      const actorUserId = requireUserId(request);
      const params = relationshipParamsSchema.parse(request.params);
      try {
        return {
          proposals: await createTrainerCollaborationC4Service(
            getDb(request.server),
          ).listProposals({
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
    '/v1/trainer/relationships/:relationshipId/proposals',
    { preHandler: requireAuth },
    async (request) => {
      const trainerUserId = requireUserId(request);
      const params = relationshipParamsSchema.parse(request.params);
      const body = proposalBodySchema.parse(request.body);
      try {
        return {
          proposal: await createTrainerCollaborationC4Service(
            getDb(request.server),
          ).createProposal({
            relationshipId: params.relationshipId,
            trainerUserId,
            targetId: body.targetId,
            patch: {
              ...(body.patch.name === undefined
                ? {}
                : { name: body.patch.name }),
              ...(body.patch.goal === undefined
                ? {}
                : { goal: body.patch.goal }),
              ...(body.patch.difficulty === undefined
                ? {}
                : { difficulty: body.patch.difficulty }),
              ...(body.patch.durationWeeks === undefined
                ? {}
                : { durationWeeks: body.patch.durationWeeks }),
              ...(body.patch.cadencePerWeek === undefined
                ? {}
                : { cadencePerWeek: body.patch.cadencePerWeek }),
            },
            ...(body.message === undefined ? {} : { message: body.message }),
            idempotencyKey: body.idempotencyKey,
          }),
        };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );

  app.post(
    '/v1/trainer/relationships/:relationshipId/proposals/:proposalId/withdraw',
    { preHandler: requireAuth },
    async (request) => {
      const trainerUserId = requireUserId(request);
      const params = proposalParamsSchema.parse(request.params);
      try {
        return {
          proposal: await createTrainerCollaborationC4Service(
            getDb(request.server),
          ).withdrawProposal({
            relationshipId: params.relationshipId,
            proposalId: params.proposalId,
            trainerUserId,
          }),
        };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );

  app.post(
    '/v1/trainer/relationships/:relationshipId/proposals/:proposalId/apply',
    { preHandler: requireAuth },
    async (request) => {
      const clientUserId = requireUserId(request);
      const params = proposalParamsSchema.parse(request.params);
      try {
        return {
          proposal: await createTrainerCollaborationC5Service(
            getDb(request.server),
          ).applyProposal({
            relationshipId: params.relationshipId,
            proposalId: params.proposalId,
            clientUserId,
          }),
        };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );

  app.post(
    '/v1/trainer/relationships/:relationshipId/proposals/:proposalId/reject',
    { preHandler: requireAuth },
    async (request) => {
      const clientUserId = requireUserId(request);
      const params = proposalParamsSchema.parse(request.params);
      try {
        return {
          proposal: await createTrainerCollaborationC5Service(
            getDb(request.server),
          ).rejectProposal({
            relationshipId: params.relationshipId,
            proposalId: params.proposalId,
            clientUserId,
          }),
        };
      } catch (error) {
        return rethrowTrainerError(error);
      }
    },
  );
};
