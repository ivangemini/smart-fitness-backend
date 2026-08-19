import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  knowledgeCategorySchema,
  publishedKnowledgeArticleListSchema,
  publishedKnowledgeArticleSchema,
} from '../../modules/knowledge/index.js';
import { requireAuth } from '../../plugins/auth.js';
import { KnowledgeReadRepository } from '../../repositories/knowledge-read-repository.js';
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

export const registerKnowledgeRoutes = (app: FastifyInstance): void => {
  const db = (app as FastifyInstance & { db: Database }).db;
  const service = new KnowledgeReaderService(new KnowledgeReadRepository(db));

  app.get(
    '/v1/knowledge/articles',
    { preHandler: requireAuth },
    async (request) => {
      const query = knowledgeListQuerySchema.parse(request.query);
      return publishedKnowledgeArticleListSchema.parse(
        await service.list({
          locale: query.locale,
          ...(query.category === undefined ? {} : { category: query.category }),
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
      const params = knowledgeArticleParamsSchema.parse(request.params);
      const query = knowledgeArticleQuerySchema.parse(request.query);
      const article = await service.getBySlug({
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
};
