import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import { repositoryErrorToAppError } from '../../lib/repository-errors.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { createRepositoryLayer } from '../../repositories/index.js';
import {
  LabDocumentService,
  LabDocumentServiceError,
  LabReviewService,
  LabReviewServiceError,
} from '../../services/labs/index.js';
import {
  confirmLabDocumentBodySchema,
  createLabDocumentUploadBodySchema,
  labDocumentParamsSchema,
  labDraftParamsSchema,
  labMarkerHistoryParamsSchema,
  labMarkerHistoryQuerySchema,
  reviewLabDraftBodySchema,
} from './schemas.js';
import { toLabDocumentDto, toLabDraftDto, toLabResultDto } from './mappers.js';

export type RegisterLabRoutesOptions = {
  objectStorageProvider?: PrivateObjectStorageProvider;
  processingAvailable?: boolean;
};

type RequestWithDb = { db: Database };

const getDb = (server: unknown): Database =>
  (server as unknown as RequestWithDb).db;

const requireUserId = (request: {
  auth?: { user: { id: string } };
}): string => {
  if (!request.auth) {
    throw new AppError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }
  return request.auth.user.id;
};

const rethrowLabError = (error: unknown): never => {
  const repositoryError = repositoryErrorToAppError(error);
  if (repositoryError) throw repositoryError;

  if (error instanceof LabDocumentServiceError) {
    const status =
      error.code === 'LAB_DOCUMENT_NOT_FOUND'
        ? 404
        : error.code === 'LAB_DOCUMENT_UPLOAD_EXPIRED'
          ? 410
          : error.code === 'LAB_DOCUMENT_STORAGE_UNAVAILABLE'
            ? 503
            : error.code === 'LAB_DOCUMENT_INVALID_INPUT'
              ? 400
              : 409;
    throw new AppError(status, error.code, error.message);
  }

  if (error instanceof LabReviewServiceError) {
    const status =
      error.code === 'LAB_REVIEW_DOCUMENT_NOT_FOUND' ||
      error.code === 'LAB_REVIEW_DRAFT_NOT_FOUND'
        ? 404
        : error.code === 'LAB_REVIEW_INVALID_CORRECTION'
          ? 400
          : 409;
    throw new AppError(status, error.code, error.message);
  }

  throw error;
};

export const registerLabRoutes = (
  app: FastifyInstance,
  options: RegisterLabRoutesOptions = {},
): void => {
  const uploadConfigured = Boolean(options.objectStorageProvider);
  const processingAvailable = options.processingAvailable === true;
  const importAvailable = uploadConfigured && processingAvailable;

  app.get(
    '/v1/labs/capabilities',
    { preHandler: requireAuth },
    async (request) => {
      requireUserId(request);
      return {
        uploadConfigured,
        processingAvailable,
        importAvailable,
        reviewRequired: true,
      };
    },
  );

  app.get(
    '/v1/labs/documents',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const repositories = createRepositoryLayer(getDb(request.server));
      try {
        const rows = await repositories.labs.listOwnedDocuments(userId);
        return { documents: rows.map(toLabDocumentDto) };
      } catch (error) {
        return rethrowLabError(error);
      }
    },
  );

  app.get('/v1/labs/markers', { preHandler: requireAuth }, async (request) => {
    const userId = requireUserId(request);
    const { limit } = labMarkerHistoryQuerySchema.parse(request.query);
    const repositories = createRepositoryLayer(getDb(request.server));
    try {
      const results = await repositories.labReads.listLatestMarkers(
        userId,
        limit,
      );
      return { markers: results.map(toLabResultDto) };
    } catch (error) {
      return rethrowLabError(error);
    }
  });

  app.get(
    '/v1/labs/documents/:documentId/results',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const { documentId } = labDocumentParamsSchema.parse(request.params);
      const repositories = createRepositoryLayer(getDb(request.server));
      try {
        const results = await repositories.labReads.listDocumentResults({
          userId,
          documentId,
        });
        return { results: results.map(toLabResultDto) };
      } catch (error) {
        return rethrowLabError(error);
      }
    },
  );

  app.post(
    '/v1/labs/documents/uploads',
    { preHandler: requireAuth },
    async (request, reply) => {
      const userId = requireUserId(request);
      if (!importAvailable || !options.objectStorageProvider) {
        throw new AppError(
          503,
          'LAB_DOCUMENT_IMPORT_UNAVAILABLE',
          'Lab document import is not configured',
        );
      }
      const body = createLabDocumentUploadBodySchema.parse(request.body);
      const repositories = createRepositoryLayer(getDb(request.server));
      const service = new LabDocumentService(
        repositories.labs,
        options.objectStorageProvider,
      );
      try {
        const result = await service.createUpload(userId, body);
        return reply.code(201).send({
          document: toLabDocumentDto(result.document),
          upload: result.upload,
        });
      } catch (error) {
        return rethrowLabError(error);
      }
    },
  );

  app.post(
    '/v1/labs/documents/:documentId/upload-complete',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      if (!importAvailable || !options.objectStorageProvider) {
        throw new AppError(
          503,
          'LAB_DOCUMENT_IMPORT_UNAVAILABLE',
          'Lab document import is not configured',
        );
      }
      const { documentId } = labDocumentParamsSchema.parse(request.params);
      const repositories = createRepositoryLayer(getDb(request.server));
      const service = new LabDocumentService(
        repositories.labs,
        options.objectStorageProvider,
      );
      try {
        return {
          document: toLabDocumentDto(
            await service.completeUpload(userId, documentId),
          ),
        };
      } catch (error) {
        return rethrowLabError(error);
      }
    },
  );

  app.get(
    '/v1/labs/documents/:documentId/review',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const { documentId } = labDocumentParamsSchema.parse(request.params);
      const repositories = createRepositoryLayer(getDb(request.server));
      const service = new LabReviewService(repositories.labs);
      try {
        const review = await service.getReview(userId, documentId);
        return {
          document: toLabDocumentDto(review.document),
          results: review.drafts.map(toLabDraftDto),
        };
      } catch (error) {
        return rethrowLabError(error);
      }
    },
  );

  app.patch(
    '/v1/labs/documents/:documentId/results/:draftId',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const { documentId, draftId } = labDraftParamsSchema.parse(
        request.params,
      );
      const body = reviewLabDraftBodySchema.parse(request.body);
      const repositories = createRepositoryLayer(getDb(request.server));
      const service = new LabReviewService(repositories.labs);
      try {
        const result =
          body.action === 'accept'
            ? await service.acceptDraft(userId, documentId, draftId)
            : body.action === 'exclude'
              ? await service.excludeDraft(userId, documentId, draftId)
              : await service.correctDraft(userId, documentId, draftId, {
                  sourceLabel: body.sourceLabel,
                  sourceValue: body.sourceValue,
                  sourceUnit: body.sourceUnit,
                  ...(body.sourceReferenceText
                    ? { sourceReferenceText: body.sourceReferenceText }
                    : {}),
                  ...(body.referenceInterval
                    ? {
                        referenceInterval: {
                          ...body.referenceInterval,
                          source: 'laboratory_report',
                        },
                      }
                    : {}),
                });
        return { result: toLabDraftDto(result) };
      } catch (error) {
        return rethrowLabError(error);
      }
    },
  );

  app.post(
    '/v1/labs/documents/:documentId/confirm',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const { documentId } = labDocumentParamsSchema.parse(request.params);
      const body = confirmLabDocumentBodySchema.parse(request.body);
      const repositories = createRepositoryLayer(getDb(request.server));
      const service = new LabReviewService(repositories.labs);
      try {
        return {
          document: toLabDocumentDto(
            await service.confirmDocument(
              userId,
              documentId,
              new Date(body.collectedAt),
            ),
          ),
        };
      } catch (error) {
        return rethrowLabError(error);
      }
    },
  );

  app.get(
    '/v1/labs/markers/:markerId/history',
    { preHandler: requireAuth },
    async (request) => {
      const userId = requireUserId(request);
      const { markerId } = labMarkerHistoryParamsSchema.parse(request.params);
      const { limit } = labMarkerHistoryQuerySchema.parse(request.query);
      const repositories = createRepositoryLayer(getDb(request.server));
      try {
        const results = await repositories.labReads.listMarkerHistory({
          userId,
          markerId,
          limit,
        });
        return { results: results.map(toLabResultDto) };
      } catch (error) {
        return rethrowLabError(error);
      }
    },
  );
};
