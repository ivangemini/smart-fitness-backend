import { z } from 'zod';

import { knowledgeLocaleSchema } from './contracts.js';

export const KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION =
  'knowledge-learning-state-v1' as const;

export const knowledgeLearningEvidenceStateSchema = z.enum([
  'read',
  'understood',
]);

export const knowledgeLearningStateValueSchema = z.enum([
  'unseen',
  'read',
  'understood',
  'refresh_useful',
]);

export const knowledgeRefreshReasonSchema = z.enum(['newer_published_version']);

export const knowledgeLearningStateSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION),
    articleId: z.string().uuid(),
    articleVersionId: z.string().uuid(),
    locale: knowledgeLocaleSchema,
    version: z.number().int().positive(),
    state: knowledgeLearningStateValueSchema,
    evidenceState: knowledgeLearningEvidenceStateSchema.nullable(),
    readAt: z.string().datetime().nullable(),
    understoodAt: z.string().datetime().nullable(),
    understoodQuizItemIds: z.array(z.string().uuid()).max(64),
    revision: z.number().int().nonnegative(),
    contentAvailable: z.boolean(),
    latestArticleVersionId: z.string().uuid().nullable(),
    latestVersion: z.number().int().positive().nullable(),
    refreshReason: knowledgeRefreshReasonSchema.nullable(),
  })
  .strict();

export const knowledgeLearningStateListSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION),
    states: z.array(knowledgeLearningStateSchema).max(500),
  })
  .strict();

export const knowledgeMarkReadRequestSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION),
  })
  .strict();

export const knowledgeQuizAnswerSchema = z
  .object({
    quizItemId: z.string().uuid(),
    selectedOptionId: z.string().trim().min(1).max(16),
  })
  .strict();

export const knowledgeQuizSubmissionSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION),
    answers: z.array(knowledgeQuizAnswerSchema).min(1).max(64),
  })
  .strict()
  .superRefine((submission, ctx) => {
    const ids = submission.answers.map((answer) => answer.quizItemId);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Quiz item ids must be unique.',
        path: ['answers'],
      });
    }
  });

export const knowledgeQuizEvaluationItemSchema = z
  .object({
    quizItemId: z.string().uuid(),
    correct: z.boolean(),
    feedback: z.string().trim().min(1).max(1_000),
  })
  .strict();

export const knowledgeQuizSubmissionResultSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION),
    passed: z.boolean(),
    correctCount: z.number().int().nonnegative(),
    totalCount: z.number().int().positive().max(64),
    evaluations: z.array(knowledgeQuizEvaluationItemSchema).min(1).max(64),
    learningState: knowledgeLearningStateSchema,
  })
  .strict();

export type KnowledgeLearningEvidenceState = z.infer<
  typeof knowledgeLearningEvidenceStateSchema
>;
export type KnowledgeLearningStateValue = z.infer<
  typeof knowledgeLearningStateValueSchema
>;
export type KnowledgeLearningState = z.infer<
  typeof knowledgeLearningStateSchema
>;
export type KnowledgeQuizSubmission = z.infer<
  typeof knowledgeQuizSubmissionSchema
>;
export type KnowledgeQuizSubmissionResult = z.infer<
  typeof knowledgeQuizSubmissionResultSchema
>;
