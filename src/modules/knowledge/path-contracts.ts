import { z } from 'zod';

import { knowledgeLocaleSchema } from './contracts.js';
import { publishedKnowledgeArticleSummarySchema } from './reader-contracts.js';

export const KNOWLEDGE_PATH_SCHEMA_VERSION = 'knowledge-path-v1' as const;

const knowledgePathSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const publishedKnowledgePathSummarySchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_PATH_SCHEMA_VERSION),
    pathId: z.string().uuid(),
    pathVersionId: z.string().uuid(),
    slug: knowledgePathSlugSchema,
    locale: knowledgeLocaleSchema,
    version: z.number().int().positive(),
    title: z.string().trim().min(1).max(240),
    summary: z.string().trim().min(1).max(800),
    publishedAt: z.string().datetime(),
    stepCount: z.number().int().min(1).max(64),
  })
  .strict();

export const publishedKnowledgePathStepSchema = z
  .object({
    position: z.number().int().min(1).max(64),
    article: publishedKnowledgeArticleSummarySchema,
  })
  .strict();

export const publishedKnowledgePathSchema = publishedKnowledgePathSummarySchema
  .extend({
    steps: z.array(publishedKnowledgePathStepSchema).min(1).max(64),
  })
  .strict()
  .superRefine((path, ctx) => {
    if (path.steps.length !== path.stepCount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['steps'],
        message: 'Knowledge path step count must match the published summary.',
      });
    }
    path.steps.forEach((step, index) => {
      if (step.position !== index + 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['steps', index, 'position'],
          message: 'Knowledge path positions must be contiguous from one.',
        });
      }
      if (step.article.locale !== path.locale) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['steps', index, 'article', 'locale'],
          message: 'Knowledge path article locale must match the path locale.',
        });
      }
    });
    const versionIds = path.steps.map((step) => step.article.articleVersionId);
    if (new Set(versionIds).size !== versionIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['steps'],
        message: 'Knowledge path exact article versions must be unique.',
      });
    }
  });

export const publishedKnowledgePathListSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_PATH_SCHEMA_VERSION),
    paths: z.array(publishedKnowledgePathSummarySchema).max(100),
  })
  .strict();

export type PublishedKnowledgePathSummary = z.infer<
  typeof publishedKnowledgePathSummarySchema
>;
export type PublishedKnowledgePath = z.infer<
  typeof publishedKnowledgePathSchema
>;
