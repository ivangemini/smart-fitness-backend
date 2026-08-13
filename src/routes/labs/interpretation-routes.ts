import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { LabInterpretationOutputContractError } from '../../modules/labs/interpretation-output-contract.js';
import { requireAuth } from '../../plugins/auth.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import {
  LabInterpretationContextService,
  LabInterpretationContextServiceError,
  LabInterpretationOrchestrator,
  LabPanelComparisonService,
  type LabInterpretationExecutionProvider,
} from '../../services/labs/index.js';
import { labDocumentParamsSchema } from './schemas.js';

type RequestWithDb = { db: Database };
const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

export const registerLabInterpretationRoutes = (
  app: FastifyInstance,
  options: { provider?: LabInterpretationExecutionProvider } = {},
): void => {
  app.get(
    '/v1/labs/interpretation-capability',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      return { available: Boolean(options.provider) };
    },
  );

  app.post(
    '/v1/labs/documents/:documentId/interpretation',
    { preHandler: requireAuth },
    async (request) => {
      if (!request.auth) {
        throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
      }
      if (!options.provider) {
        throw new AppError(
          503,
          'LAB_INTERPRETATION_UNAVAILABLE',
          'Lab interpretation is not configured',
        );
      }

      const { documentId } = labDocumentParamsSchema.parse(request.params);
      const repositories = createRepositoryLayer(getDb(request.server));
      const comparison = new LabPanelComparisonService({
        documents: repositories.labs,
        reads: repositories.labReads,
      });
      const context = new LabInterpretationContextService({
        documents: repositories.labs,
        reads: repositories.labReads,
        comparison,
      });
      const orchestrator = new LabInterpretationOrchestrator({
        context,
        audit: repositories.labInterpretationRuns,
        provider: options.provider,
      });

      try {
        const result = await orchestrator.run({
          userId: request.auth.user.id,
          documentId,
        });
        return {
          interpretation: {
            runId: result.runId,
            contextVersion: result.contextVersion,
            output: result.output,
          },
        };
      } catch (error) {
        if (error instanceof LabInterpretationContextServiceError) {
          throw new AppError(404, error.code, error.message);
        }
        if (error instanceof LabInterpretationOutputContractError) {
          throw new AppError(
            502,
            'LAB_INTERPRETATION_OUTPUT_INVALID',
            'Lab interpretation provider returned invalid structured output',
          );
        }
        throw error;
      }
    },
  );
};
