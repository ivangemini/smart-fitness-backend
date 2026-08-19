import { z } from 'zod';

import { KNOWLEDGE_SCHEMA_VERSION } from './contracts.js';

export const knowledgeQuizEvaluationRequestSchema = z
  .object({
    articleVersionId: z.string().uuid(),
    quizItemId: z.string().uuid(),
    selectedOptionId: z.string().trim().min(1).max(16),
  })
  .strict();

export const knowledgeQuizEvaluationResponseSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_SCHEMA_VERSION),
    articleVersionId: z.string().uuid(),
    quizItemId: z.string().uuid(),
    selectedOptionId: z.string().trim().min(1).max(16),
    correct: z.boolean(),
    correctOption: z
      .object({
        id: z.string().trim().min(1).max(16),
        label: z.string().trim().min(1).max(500),
      })
      .strict(),
    feedback: z.string().trim().min(1).max(500),
  })
  .strict();

export type KnowledgeQuizEvaluationRequest = z.infer<
  typeof knowledgeQuizEvaluationRequestSchema
>;
export type KnowledgeQuizEvaluationResponse = z.infer<
  typeof knowledgeQuizEvaluationResponseSchema
>;
