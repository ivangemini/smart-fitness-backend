import {
  KNOWLEDGE_SCHEMA_VERSION,
  knowledgeQuizEvaluationResponseSchema,
  type KnowledgeQuizEvaluationRequest,
  type KnowledgeQuizEvaluationResponse,
} from '../../modules/knowledge/index.js';
import type { KnowledgeQuizEvaluationRepository } from '../../repositories/knowledge-quiz-evaluation-repository.js';

export class KnowledgeQuizEvaluationUnavailableError extends Error {
  constructor() {
    super('Knowledge quiz item is unavailable for this article version.');
    this.name = 'KnowledgeQuizEvaluationUnavailableError';
  }
}

export class KnowledgeQuizSelectionError extends Error {
  constructor() {
    super('Selected Knowledge quiz option does not exist.');
    this.name = 'KnowledgeQuizSelectionError';
  }
}

export class KnowledgeQuizEvaluationService {
  constructor(
    private readonly reads: Pick<
      KnowledgeQuizEvaluationRepository,
      'getPublishedQuizItem'
    >,
  ) {}

  async evaluate(
    input: KnowledgeQuizEvaluationRequest,
  ): Promise<KnowledgeQuizEvaluationResponse> {
    const item = await this.reads.getPublishedQuizItem({
      articleVersionId: input.articleVersionId,
      quizItemId: input.quizItemId,
    });
    if (!item) throw new KnowledgeQuizEvaluationUnavailableError();

    const selectedOption = item.options.find(
      (option) => option.id === input.selectedOptionId,
    );
    if (!selectedOption) throw new KnowledgeQuizSelectionError();

    const correctOption = item.options.find(
      (option) => option.id === item.correctOptionId,
    );
    if (!correctOption) throw new KnowledgeQuizEvaluationUnavailableError();

    return knowledgeQuizEvaluationResponseSchema.parse({
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      articleVersionId: item.articleVersionId,
      quizItemId: item.quizItemId,
      selectedOptionId: selectedOption.id,
      correct: selectedOption.id === correctOption.id,
      correctOption: {
        id: correctOption.id,
        label: correctOption.label,
      },
      feedback: selectedOption.feedback,
    });
  }
}
