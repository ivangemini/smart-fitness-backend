import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  knowledgeCategorySchema,
  knowledgeLearningStateListSchema,
  knowledgeLearningStateSchema,
  knowledgeMarkReadRequestSchema,
  knowledgeQuizSubmissionResultSchema,
  knowledgeQuizSubmissionSchema,
  publishedKnowledgeArticleListSchema,
  publishedKnowledgeArticleSchema,
  publishedKnowledgePathListSchema,
  publishedKnowledgePathSchema,
} from '../../modules/knowledge/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { KnowledgeLearningStateRepository } from '../../repositories/knowledge-learning-state-repository.js';
import { KnowledgePathRepository } from '../../repositories/knowledge-path-repository.js';
import { KnowledgeReadRepository } from '../../repositories/knowledge-read-repository.js';
import { KnowledgeLearningStateService } from '../../services/knowledge/knowledge-learning-state-service.js';
import { KnowledgePathService } from '../../services/knowledge/knowledge-path-service.js';
import { KnowledgeReaderService } from '../../services/knowledge/knowledge-reader-service.js';

export const knowledgeListQuerySchema = z
  .object({
    locale: z.enum(['en', 'ru']).default('en'),
    category: knowledgeCategorySchema.optional(),
    conceptId: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-z0-9_]+$/)
      .optional(),
    query: z.string().trim().min(1).max(80).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

const knowledgeLocaleQuerySchema = z
  .object({ locale: z.enum(['en', 'ru']).default('en') })
  .strict();

const knowledgePathListQuerySchema = z
  .object({
    locale: z.enum(['en', 'ru']).default('en'),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

const slugParamsSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  })
  .strict();

const knowledgeArticleVersionParamsSchema = z
  .object({ articleVersionId: z.string().uuid() })
  .strict();

const knowledgeLearningStateListQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(500).optional() })
  .strict();

export const registerKnowledgeRoutes = (app: FastifyInstance): void => {
  const db = (app as FastifyInstance & { db: Database }).db;
  const readerRepository = new KnowledgeReadRepository(db);
  const readerService = new KnowledgeReaderService(readerRepository);
  const pathService = new KnowledgePathService(
    new KnowledgePathRepository(db),
    readerRepository,
  );
  const learningService = new KnowledgeLearningStateService(
    readerRepository,
    new KnowledgeLearningStateRepository(db),
  );

  app.get(
    '/v1/knowledge/articles',
    { preHandler: requireAuth },
    async (request) => {
      const query = knowledgeListQuerySchema.parse(request.query);
      return publishedKnowledgeArticleListSchema.parse(
        await readerService.list({
          locale: query.locale,
          ...(query.category === undefined
            ? {}
            : { category: query.category }),
          ...(query.conceptId === undefined
            ? {}
            : { conceptId: query.conceptId }),
          ...(query.query === undefined ? {} : { query: query.query }),
          ...(query.limit === undefined ? {} : { limit: query.limit }),
        }),
      );
    },
  );

  app.get(
    '/v1/knowledge/articles/:slug',
    { preHandler: requireAuth },
    async (request) => {
      const params = slugParamsSchema.parse(request.params);
      const query = knowledgeLocaleQuerySchema.parse(request.query);
      const article = await readerService.getBySlug({
        slug: params.slug,
        locale: query.locale,
      });
      if (!article) {
        throw new AppError(
          404,
          'KNOWLEDGE_ARTICLE_NOT_FOUND',
          'Knowledge article not found',
        );
      }
      return publishedKnowledgeArticleSchema.parse(article);
    },
  );

  app.get(
    '/v1/knowledge/paths',
    { preHandler: requireAuth },
    async (request) => {
      const query = knowledgePathListQuerySchema.parse(request.query);
      return publishedKnowledgePathListSchema.parse(
        await pathService.list({
          locale: query.locale,
          ...(query.limit === undefined ? {} : { limit: query.limit }),
        }),
      );
    },
  );

  app.get(
    '/v1/knowledge/paths/:slug',
    { preHandler: requireAuth },
    async (request) => {
      const params = slugParamsSchema.parse(request.params);
      const query = knowledgeLocaleQuerySchema.parse(request.query);
      const path = await pathService.getBySlug({
        slug: params.slug,
        locale: query.locale,
      });
      if (!path) {
        throw new AppError(
          404,
          'KNOWLEDGE_PATH_NOT_FOUND',
          'Knowledge path not found',
        );
      }
      return publishedKnowledgePathSchema.parse(path);
    },
  );

  app.get(
    '/v1/knowledge/learning-states',
    { preHandler: requireAuth },
    async (request) => {
      const query = knowledgeLearningStateListQuerySchema.parse(request.query);
      return knowledgeLearningStateListSchema.parse(
        await learningService.list({
          userId: request.auth!.user.id,
          ...(query.limit === undefined ? {} : { limit: query.limit }),
        }),
      );
    },
  );

  app.get(
    '/v1/knowledge/article-versions/:articleVersionId/learning-state',
    { preHandler: requireAuth },
    async (request) => {
      const params = knowledgeArticleVersionParamsSchema.parse(request.params);
      return knowledgeLearningStateSchema.parse(
        await learningService.get({
          userId: request.auth!.user.id,
          articleVersionId: params.articleVersionId,
        }),
      );
    },
  );

  app.post(
    '/v1/knowledge/article-versions/:articleVersionId/learning-state/read',
    { preHandler: requireAuth },
    async (request) => {
      const params = knowledgeArticleVersionParamsSchema.parse(request.params);
      knowledgeMarkReadRequestSchema.parse(request.body);
      return knowledgeLearningStateSchema.parse(
        await learningService.markRead({
          userId: request.auth!.user.id,
          articleVersionId: params.articleVersionId,
        }),
      );
    },
  );

  app.post(
    '/v1/knowledge/article-versions/:articleVersionId/quiz/evaluate',
    { preHandler: requireAuth },
    async (request) => {
      const params = knowledgeArticleVersionParamsSchema.parse(request.params);
      const submission = knowledgeQuizSubmissionSchema.parse(request.body);
      return knowledgeQuizSubmissionResultSchema.parse(
        await learningService.evaluateQuiz({
          userId: request.auth!.user.id,
          articleVersionId: params.articleVersionId,
          submission,
        }),
      );
    },
  );
};
