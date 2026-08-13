import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import { requireAuth } from '../../plugins/auth.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import {
  LabPanelComparisonService,
  LabPanelComparisonServiceError,
} from '../../services/labs/index.js';
import { labPanelComparisonQuerySchema } from './schemas.js';

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const toReferenceInterval = (input: {
  referenceLow: number | null;
  referenceHigh: number | null;
  referenceUnit: string | null;
}) =>
  input.referenceUnit === null ||
  (input.referenceLow === null && input.referenceHigh === null)
    ? null
    : {
        low: input.referenceLow,
        high: input.referenceHigh,
        unit: input.referenceUnit,
      };

const toSnapshotDto = (snapshot: {
  markerId: string;
  value: number;
  unit: string;
  semanticState: string;
  referenceLow: number | null;
  referenceHigh: number | null;
  referenceUnit: string | null;
  collectedAt: Date;
}) => ({
  markerId: snapshot.markerId,
  value: snapshot.value,
  unit: snapshot.unit,
  semanticState: snapshot.semanticState,
  referenceInterval: toReferenceInterval(snapshot),
  collectedAt: snapshot.collectedAt.toISOString(),
});

export const registerLabComparisonRoutes = (app: FastifyInstance): void => {
  app.get('/v1/labs/compare', { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }

    const query = labPanelComparisonQuerySchema.parse(request.query);
    const repositories = createRepositoryLayer(getDb(request.server));
    const service = new LabPanelComparisonService({
      documents: repositories.labs,
      reads: repositories.labReads,
    });

    try {
      const comparison = await service.compare({
        userId: request.auth.user.id,
        previousDocumentId: query.previousDocumentId,
        currentDocumentId: query.currentDocumentId,
      });
      return {
        comparison: {
          previousDocumentId: comparison.previousDocumentId,
          currentDocumentId: comparison.currentDocumentId,
          previousCollectedAt: comparison.previousCollectedAt.toISOString(),
          currentCollectedAt: comparison.currentCollectedAt.toISOString(),
          interpretation: 'classification_movement_only' as const,
          items: comparison.items.map((item) => ({
            markerId: item.markerId,
            state: item.state,
            previous: item.previous ? toSnapshotDto(item.previous) : null,
            current: toSnapshotDto(item.current),
          })),
        },
      };
    } catch (error) {
      const repositoryError = repositoryErrorToAppError(error);
      if (repositoryError) throw repositoryError;
      if (error instanceof LabPanelComparisonServiceError) {
        throw new AppError(
          error.code === 'LAB_PANEL_NOT_AVAILABLE' ? 404 : 400,
          error.code,
          error.message,
        );
      }
      throw error;
    }
  });
};
