import { z } from 'zod';

export const KNOWLEDGE_QUIZ_ANSWER_SCHEMA_VERSION =
  'knowledge-quiz-answer-v1' as const;

export const knowledgeQuizAnswerInputSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_QUIZ_ANSWER_SCHEMA_VERSION),
    articleVersionId: z.string().uuid(),
    selectedOptionId: z.string().trim().min(1).max(16),
  })
  .strict();

export const knowledgeQuizEvaluatedOptionSchema = z
  .object({
    id: z.string().trim().min(1).max(16),
    label: z.string().trim().min(1).max(500),
    feedback: z.string().trim().min(1).max(1_000),
    correct: z.boolean(),
  })
  .strict();

export const knowledgeQuizAnswerResultSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_QUIZ_ANSWER_SCHEMA_VERSION),
    articleId: z.string().uuid(),
    articleVersionId: z.string().uuid(),
    quizItemId: z.string().uuid(),
    selectedOptionId: z.string().trim().min(1).max(16),
    correctOptionId: z.string().trim().min(1).max(16),
    correct: z.boolean(),
    options: z.array(knowledgeQuizEvaluatedOptionSchema).length(4),
  })
  .strict()
  .superRefine((result, ctx) => {
    const optionIds = result.options.map((option) => option.id);
    if (new Set(optionIds).size !== optionIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'Evaluated quiz option ids must be unique.',
      });
    }
    if (!optionIds.includes(result.selectedOptionId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['selectedOptionId'],
        message: 'Selected option must reference an evaluated option.',
      });
    }
    if (!optionIds.includes(result.correctOptionId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctOptionId'],
        message: 'Correct option must reference an evaluated option.',
      });
    }
    const correctOptions = result.options.filter((option) => option.correct);
    if (
      correctOptions.length !== 1 ||
      correctOptions[0]?.id !== result.correctOptionId ||
      result.correct !== (result.selectedOptionId === result.correctOptionId)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correct'],
        message: 'Quiz correctness fields must be internally consistent.',
      });
    }
  });

export type KnowledgeQuizAnswerInput = z.infer<
  typeof knowledgeQuizAnswerInputSchema
>;
export type KnowledgeQuizAnswerResult = z.infer<
  typeof knowledgeQuizAnswerResultSchema
>;
