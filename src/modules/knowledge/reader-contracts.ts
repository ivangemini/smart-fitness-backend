import { z } from 'zod';

import {
  KNOWLEDGE_SCHEMA_VERSION,
  knowledgeArticleFormatSchema,
  knowledgeCategorySchema,
  knowledgeEvidenceStrengthSchema,
  knowledgeLocaleSchema,
  knowledgeRiskTierSchema,
  knowledgeSourceTypeSchema,
} from './contracts.js';

export const publishedKnowledgeSourceSchema = z
  .object({
    id: z.string().uuid(),
    sourceType: knowledgeSourceTypeSchema,
    title: z.string().trim().min(1).max(500),
    publisher: z.string().trim().min(1).max(240),
    publishedAt: z.string().datetime().nullable(),
    url: z.string().url().max(2_000).nullable(),
    doi: z.string().trim().min(1).max(200).nullable(),
  })
  .strict();

export const publishedKnowledgeClaimSchema = z
  .object({
    id: z.string().uuid(),
    text: z.string().trim().min(1).max(1_200),
    evidenceStrength: knowledgeEvidenceStrengthSchema,
    sources: z.array(publishedKnowledgeSourceSchema).min(1).max(24),
  })
  .strict();

export const publishedKnowledgeQuizOptionSchema = z
  .object({
    id: z.string().trim().min(1).max(16),
    label: z.string().trim().min(1).max(500),
  })
  .strict();

export const publishedKnowledgeQuizItemSchema = z
  .object({
    id: z.string().uuid(),
    conceptIds: z.array(z.string().trim().min(1).max(80)).min(1).max(8),
    questionType: z.enum([
      'recall',
      'understanding',
      'application',
      'misconception',
    ]),
    question: z.string().trim().min(1).max(1_000),
    options: z.array(publishedKnowledgeQuizOptionSchema).length(4),
  })
  .strict();

export const publishedKnowledgeArticleSummarySchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_SCHEMA_VERSION),
    articleId: z.string().uuid(),
    articleVersionId: z.string().uuid(),
    slug: z.string().trim().min(1).max(120),
    locale: knowledgeLocaleSchema,
    version: z.number().int().positive(),
    primaryConceptId: z.string().trim().min(1).max(80),
    conceptIds: z.array(z.string().trim().min(1).max(80)).min(1).max(24),
    category: knowledgeCategorySchema,
    format: knowledgeArticleFormatSchema,
    riskTier: knowledgeRiskTierSchema,
    title: z.string().trim().min(1).max(240),
    summary: z.string().trim().min(1).max(800),
    publishedAt: z.string().datetime(),
  })
  .strict();

export const publishedKnowledgeArticleSchema =
  publishedKnowledgeArticleSummarySchema
    .extend({
      bodyMarkdown: z.string().trim().min(1).max(80_000),
      claims: z.array(publishedKnowledgeClaimSchema).min(1).max(80),
      quizItems: z.array(publishedKnowledgeQuizItemSchema).min(1).max(80),
    })
    .strict();

export const publishedKnowledgeArticleListSchema = z
  .object({
    articles: z.array(publishedKnowledgeArticleSummarySchema).max(200),
  })
  .strict();

export type PublishedKnowledgeSource = z.infer<
  typeof publishedKnowledgeSourceSchema
>;
export type PublishedKnowledgeClaim = z.infer<
  typeof publishedKnowledgeClaimSchema
>;
export type PublishedKnowledgeQuizItem = z.infer<
  typeof publishedKnowledgeQuizItemSchema
>;
export type PublishedKnowledgeArticleSummary = z.infer<
  typeof publishedKnowledgeArticleSummarySchema
>;
export type PublishedKnowledgeArticle = z.infer<
  typeof publishedKnowledgeArticleSchema
>;
