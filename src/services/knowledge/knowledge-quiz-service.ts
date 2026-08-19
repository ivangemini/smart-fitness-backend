import {
  evaluateKnowledgePublication,
  KNOWLEDGE_QUIZ_ANSWER_SCHEMA_VERSION,
  knowledgeQuizAnswerResultSchema,
  type KnowledgeQuizAnswerResult,
} from '../../modules/knowledge/index.js';
import type { KnowledgeReadRepository } from '../../repositories/knowledge-read-repository.js';

export type KnowledgeQuizEvaluation =
  | { status: 'ok'; result: KnowledgeQuizAnswerResult }
  | { status: 'not_found' }
  | { status: 'invalid_option' };

export class KnowledgeQuizService {
  constructor(
    private readonly reads: Pick<
      KnowledgeReadRepository,
      'getPublishedCandidateByVersion'
    >,
  ) {}

  async evaluateAnswer(input: {
    slug: string;
    locale: 'en' | 'ru';
    articleVersionId: string;
    quizItemId: string;
    selectedOptionId: string;
  }): Promise<KnowledgeQuizEvaluation> {
    const candidate = await this.reads.getPublishedCandidateByVersion({
      slug: input.slug,
      locale: input.locale,
      articleVersionId: input.articleVersionId,
    });
    if (!candidate || !evaluateKnowledgePublication(candidate).publishable) {
      return { status: 'not_found' };
    }
    if (!candidate.version.publishedAt) return { status: 'not_found' };

    const quizItem = candidate.quizItems.find(
      (item) => item.id === input.quizItemId,
    );
    if (!quizItem) return { status: 'not_found' };

    if (!quizItem.options.some((option) => option.id === input.selectedOptionId)) {
      return { status: 'invalid_option' };
    }

    return {
      status: 'ok',
      result: knowledgeQuizAnswerResultSchema.parse({
        schemaVersion: KNOWLEDGE_QUIZ_ANSWER_SCHEMA_VERSION,
        articleId: candidate.article.id,
        articleVersionId: candidate.version.id,
        quizItemId: quizItem.id,
        selectedOptionId: input.selectedOptionId,
        correctOptionId: quizItem.correctOptionId,
        correct: input.selectedOptionId === quizItem.correctOptionId,
        options: quizItem.options.map((option) => ({
          id: option.id,
          label: option.label,
          feedback: option.feedback,
          correct: option.id === quizItem.correctOptionId,
        })),
      }),
    };
  }
}
