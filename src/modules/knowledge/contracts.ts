import { z } from 'zod';

export const KNOWLEDGE_SCHEMA_VERSION = 'knowledge-v1' as const;

export const knowledgeCategorySchema = z.enum([
  'training',
  'nutrition',
  'physiology',
  'recovery',
  'body_composition',
  'labs',
]);

export const knowledgeRiskTierSchema = z.enum([
  'tier_1',
  'tier_2',
  'tier_3',
]);

export const knowledgeArticleFormatSchema = z.enum([
  'quick_lesson',
  'standard',
  'deep_dive',
  'practical_guide',
  'reference',
]);

export const knowledgeReviewStateSchema = z.enum([
  'draft',
  'review_ready',
  'approved',
  'rejected',
]);

export const knowledgeEvidenceStrengthSchema = z.enum([
  'limited',
  'moderate',
  'strong',
]);

export const knowledgeConceptSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_SCHEMA_VERSION),
    id: z.string().trim().min(1).max(80).regex(/^[a-z0-9_]+$/),
    category: knowledgeCategorySchema,
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().min(1).max(600),
  })
  .strict();

export const knowledgeSourceSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_SCHEMA_VERSION),
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(500),
    publisher: z.string().trim().min(1).max(240),
    publishedAt: z.string().datetime().nullable(),
    url: z.string().url().max(2_000).nullable(),
    doi: z.string().trim().min(1).max(200).nullable(),
    allowlisted: z.boolean(),
  })
  .strict();

export const knowledgeClaimSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_SCHEMA_VERSION),
    id: z.string().uuid(),
    articleVersionId: z.string().uuid(),
    text: z.string().trim().min(1).max(1_200),
    evidenceStrength: knowledgeEvidenceStrengthSchema,
    reviewState: knowledgeReviewStateSchema,
    sourceIds: z.array(z.string().uuid()).min(1).max(24),
    humanReviewed: z.boolean(),
  })
  .strict();

export const knowledgeArticleVersionSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_SCHEMA_VERSION),
    id: z.string().uuid(),
    articleId: z.string().uuid(),
    conceptIds: z.array(z.string().trim().min(1).max(80)).min(1).max(24),
    version: z.number().int().positive(),
    title: z.string().trim().min(1).max(240),
    summary: z.string().trim().min(1).max(800),
    bodyMarkdown: z.string().trim().min(1).max(80_000),
    category: knowledgeCategorySchema,
    format: knowledgeArticleFormatSchema,
    riskTier: knowledgeRiskTierSchema,
    reviewState: knowledgeReviewStateSchema,
    humanReviewed: z.boolean(),
    createdAt: z.string().datetime(),
    publishedAt: z.string().datetime().nullable(),
  })
  .strict();

export const knowledgeQuizOptionSchema = z
  .object({
    id: z.string().trim().min(1).max(16),
    label: z.string().trim().min(1).max(500),
    feedback: z.string().trim().min(1).max(1_000),
  })
  .strict();

export const knowledgeQuizItemSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_SCHEMA_VERSION),
    id: z.string().uuid(),
    articleVersionId: z.string().uuid(),
    conceptIds: z.array(z.string().trim().min(1).max(80)).min(1).max(8),
    claimIds: z.array(z.string().uuid()).min(1).max(8),
    questionType: z.enum(['recall', 'understanding', 'application', 'misconception']),
    question: z.string().trim().min(1).max(1_000),
    options: z.array(knowledgeQuizOptionSchema).length(4),
    correctOptionId: z.string().trim().min(1).max(16),
    reviewState: knowledgeReviewStateSchema,
    humanReviewed: z.boolean(),
  })
  .strict()
  .superRefine((item, ctx) => {
    const optionIds = item.options.map((option) => option.id);
    if (new Set(optionIds).size !== optionIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Quiz option ids must be unique.',
        path: ['options'],
      });
    }
    if (!optionIds.includes(item.correctOptionId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'correctOptionId must reference one of the four options.',
        path: ['correctOptionId'],
      });
    }
  });

export type KnowledgeConcept = z.infer<typeof knowledgeConceptSchema>;
export type KnowledgeSource = z.infer<typeof knowledgeSourceSchema>;
export type KnowledgeClaim = z.infer<typeof knowledgeClaimSchema>;
export type KnowledgeArticleVersion = z.infer<typeof knowledgeArticleVersionSchema>;
export type KnowledgeQuizItem = z.infer<typeof knowledgeQuizItemSchema>;
