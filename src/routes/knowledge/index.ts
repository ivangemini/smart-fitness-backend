import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  knowledgeCategorySchema,
  knowledgeQuizAnswerInputSchema,
  knowledgeQuizAnswerResultSchema,
  publishedKnowledgeArticleListSchema,
  publishedKnowledgeArticleSchema,
} from '../../modules/knowledge/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { KnowledgeReadRepository } from '../../repositories/knowledge-read-repository.js';
import { KnowledgeQuizService } from '../../services/knowledge/knowledge-quiz-service.js';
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

const knowledgeArticleQuerySchema = z
  .object({
    locale: z.enum(['en', 'ru']).default('en'),
  })
  .strict();

const knowledgeArticleParamsSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  })
  .strict();

const knowledgeQuizParamsSchema = knowledgeArticleParamsSchema
  .extend({
    quizItemId: z.string().uuid(),
  })
  .strict();

export const registerKnowledgeRoutes = (app: FastifyInstance): void => {
  const db = (app as FastifyInstance & { db: Database }).db;
  const reads = new KnowledgeReadRepository(db);
  const readerService = new KnowledgeReaderService(reads);
  const quizService = new KnowledgeQuizService(reads);

  app.get(
    '/v1/knowledge/articles',
    { preHandler: requireAuth },
    async (request) => {
      const query = knowledgeListQuerySchema.parse(request.query);
      return publishedKnowledgeArticleListSchema.parse(
        await readerService.list(query),
      );
    },
  );

  app.get(
    '/v1/knowledge/articles/:slug',
    { preHandler: requireAuth },
    async (request) => {
      const params = knowledgeArticleParamsSchema.parse(request.params);
      const query = knowledgeArticleQuerySchema.parse(request.query);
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

  app.post(
    '/v1/knowledge/articles/:slug/quiz/:quizItemId/evaluate',
    { preHandler: requireAuth },
    async (request) => {
      const params = knowledgeQuizParamsSchema.parse(request.params);
      const query = knowledgeArticleQuerySchema.parse(request.query);
      const body = knowledgeQuizAnswerInputSchema.parse(request.body);
      const evaluation = await quizService.evaluateAnswer({
        slug: params.slug,
        locale: query.locale,
        articleVersionId: body.articleVersionId,
        quizItemId: params.quizItemId,
        selectedOptionId: body.selectedOptionId,
      });

      if (evaluation.status === 'not_found') {
        throw new AppError(
          404,
          'KNOWLEDGE_QUIZ_NOT_FOUND',
          'Knowledge quiz item not found for this article version',
        );
      }
      if (evaluation.status === 'invalid_option') {
        throw new AppError(
          400,
          'KNOWLEDGE_QUIZ_OPTION_INVALID',
          'Knowledge quiz option is invalid',
        );
      }
      return knowledgeQuizAnswerResultSchema.parse(evaluation.result);
    },
  );
};
