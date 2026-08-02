import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import type { StructuredModelClient } from '../../modules/coach/agents/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import {
  createCoachRunTrustService,
  createCombinedCoachOrchestrator,
  createCombinedCoachProposalOrchestrator,
  createCombinedEffectiveStrengthConfirmationService,
  createCombinedNutritionConfirmationService,
  createNutritionCoachOrchestrator,
  createNutritionTargetConfirmationService,
  createSafetyRecoveryOrchestrator,
  createStrengthCoachOrchestrator,
  createStrengthStrategyConfirmationService,
} from '../../services/coach/index.js';
import { buildCoachCapabilities } from './capabilities.js';
import {
  coachRunHistoryQuerySchema,
  coachRunParamsSchema,
  confirmCoachRunBodySchema,
  startCombinedCoachRunBodySchema,
  startNutritionCoachRunBodySchema,
  startSafetyRecoveryRunBodySchema,
  startStrengthCoachRunBodySchema,
} from './schemas.js';

export type RegisterCoachRoutesOptions = {
  modelClient?: StructuredModelClient;
};

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const rethrowRepositoryError = (error: unknown): never => {
  const appError = repositoryErrorToAppError(error);
  if (appError) throw appError;
  throw error;
};

export const registerCoachRoutes = (
  app: FastifyInstance,
  options: RegisterCoachRoutesOptions = {},
): void => {
  app.get(
    '/v1/coach/capabilities',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      return buildCoachCapabilities({
        nutritionStructuredStrategyProposal: Boolean(options.modelClient),
        strengthStructuredStrategyProposal: Boolean(options.modelClient),
      });
    },
  );

  app.get('/v1/coach/runs', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }
    const query = coachRunHistoryQuerySchema.parse(request.query);
    try {
      const runs = await createRepositoryLayer(
        getDb(request.server),
      ).coachRuns.listRecentForUser({
        userId: request.auth.user.id,
        limit: query.limit,
        ...(query.domain ? { domain: query.domain } : {}),
        ...(query.status ? { status: query.status } : {}),
      });
      return { runs };
    } catch (error) {
      return rethrowRepositoryError(error);
    }
  });

  app.post(
    '/v1/coach/strength/runs',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      const body = startStrengthCoachRunBodySchema.parse(request.body);
      const orchestrator = createStrengthCoachOrchestrator(
        getDb(request.server),
        options.modelClient ? { modelClient: options.modelClient } : {},
      );
      try {
        const run = await orchestrator.startRun(request.auth.user.id, {
          requestType: body.requestType,
          ...(body.requestedSessionId
            ? { requestedSessionId: body.requestedSessionId }
            : {}),
          ...(body.historyLimit === undefined
            ? {}
            : { historyLimit: body.historyLimit }),
          ...(body.idempotencyKey
            ? { idempotencyKey: body.idempotencyKey }
            : {}),
        });
        return reply.code(201).send(run);
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );

  app.post(
    '/v1/coach/nutrition/runs',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      const body = startNutritionCoachRunBodySchema.parse(request.body);
      const orchestrator = createNutritionCoachOrchestrator(
        getDb(request.server),
        options.modelClient ? { modelClient: options.modelClient } : {},
      );
      try {
        const run = await orchestrator.startRun(request.auth.user.id, {
          requestType: body.requestType,
          ...(body.lookbackDays === undefined
            ? {}
            : { lookbackDays: body.lookbackDays }),
          ...(body.idempotencyKey
            ? { idempotencyKey: body.idempotencyKey }
            : {}),
        });
        return reply.code(201).send(run);
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );

  app.post(
    '/v1/coach/safety/runs',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      const body = startSafetyRecoveryRunBodySchema.parse(request.body);
      const orchestrator = createSafetyRecoveryOrchestrator(
        getDb(request.server),
      );
      try {
        const run = await orchestrator.startRun(request.auth.user.id, {
          ...(body.lookbackDays === undefined
            ? {}
            : { lookbackDays: body.lookbackDays }),
          ...(body.idempotencyKey
            ? { idempotencyKey: body.idempotencyKey }
            : {}),
        });
        return reply.code(201).send(run);
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );

  app.post(
    '/v1/coach/combined/runs',
    { preHandler: requireAuth },
    async (request, reply) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      const body = startCombinedCoachRunBodySchema.parse(request.body);
      const db = getDb(request.server);
      const orchestrator =
        body.requestType === 'combined_proposal_review'
          ? createCombinedCoachProposalOrchestrator(db)
          : createCombinedCoachOrchestrator(db);
      try {
        const run = await orchestrator.startRun(request.auth.user.id, {
          ...(body.requestedSessionId
            ? { requestedSessionId: body.requestedSessionId }
            : {}),
          ...(body.strengthHistoryLimit === undefined
            ? {}
            : { strengthHistoryLimit: body.strengthHistoryLimit }),
          ...(body.nutritionLookbackDays === undefined
            ? {}
            : { nutritionLookbackDays: body.nutritionLookbackDays }),
          ...(body.safetyLookbackDays === undefined
            ? {}
            : { safetyLookbackDays: body.safetyLookbackDays }),
          ...(body.idempotencyKey
            ? { idempotencyKey: body.idempotencyKey }
            : {}),
        });
        return reply.code(201).send(run);
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );

  app.post(
    '/v1/coach/runs/:runId/confirm-effective-strength',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      const params = coachRunParamsSchema.parse(request.params);
      const body = confirmCoachRunBodySchema.parse(request.body);
      try {
        return await createCombinedEffectiveStrengthConfirmationService(
          getDb(request.server),
        ).confirm({
          runId: params.runId,
          userId: request.auth.user.id,
          deviceId: request.auth.device.id,
          idempotencyKey: body.idempotencyKey,
        });
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );

  app.post(
    '/v1/coach/runs/:runId/confirm-nutrition',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      const params = coachRunParamsSchema.parse(request.params);
      const body = confirmCoachRunBodySchema.parse(request.body);
      try {
        return await createCombinedNutritionConfirmationService(
          getDb(request.server),
        ).confirm({
          runId: params.runId,
          userId: request.auth.user.id,
          deviceId: request.auth.device.id,
          idempotencyKey: body.idempotencyKey,
        });
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );

  app.post(
    '/v1/coach/runs/:runId/confirm',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      const params = coachRunParamsSchema.parse(request.params);
      const body = confirmCoachRunBodySchema.parse(request.body);
      const db = getDb(request.server);
      try {
        const run = await createRepositoryLayer(db).coachRuns.getWithAgents(
          params.runId,
          request.auth.user.id,
        );
        if (!run) {
          throw new AppError(
            404,
            'COACH_RUN_NOT_FOUND',
            'Coach run was not found',
          );
        }
        if (
          run.run.domain === 'safety_recovery' ||
          run.run.domain === 'combined'
        ) {
          throw new AppError(
            409,
            'COACH_PROPOSAL_NOT_CONFIRMABLE',
            'This Coach review does not create a confirmable proposal',
          );
        }
        const service =
          run.run.domain === 'strength'
            ? createStrengthStrategyConfirmationService(db)
            : createNutritionTargetConfirmationService(db);
        return await service.confirm({
          runId: params.runId,
          userId: request.auth.user.id,
          deviceId: request.auth.device.id,
          idempotencyKey: body.idempotencyKey,
        });
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );

  app.get(
    '/v1/coach/runs/:runId',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      const params = coachRunParamsSchema.parse(request.params);
      try {
        return await createCoachRunTrustService(getDb(request.server)).getRun(
          request.auth.user.id,
          params.runId,
        );
      } catch (error) {
        return rethrowRepositoryError(error);
      }
    },
  );
};
