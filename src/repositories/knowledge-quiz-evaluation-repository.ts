import { and, eq, isNotNull } from 'drizzle-orm';

import {
  knowledgeArticles,
  knowledgeArticleVersions,
  knowledgeQuizItems,
} from '../schema/knowledge/index.js';
import { BaseRepository } from './base.js';

export type PublishedKnowledgeQuizEvaluationRow = {
  articleId: string;
  articleVersionId: string;
  riskTier: 'tier_1' | 'tier_2' | 'tier_3';
  quizItemId: string;
  options: Array<{ id: string; label: string; feedback: string }>;
  correctOptionId: string;
};

export class KnowledgeQuizEvaluationRepository extends BaseRepository {
  async getPublishedQuizItem(input: {
    articleVersionId: string;
    quizItemId: string;
  }): Promise<PublishedKnowledgeQuizEvaluationRow | null> {
    const rows = await this.execute(
      () =>
        this.db
          .select({
            articleId: knowledgeArticles.id,
            articleVersionId: knowledgeArticleVersions.id,
            riskTier: knowledgeArticles.riskTier,
            versionHumanReviewed: knowledgeArticleVersions.humanReviewed,
            quizItemId: knowledgeQuizItems.id,
            quizHumanReviewed: knowledgeQuizItems.humanReviewed,
            options: knowledgeQuizItems.options,
            correctOptionId: knowledgeQuizItems.correctOptionId,
          })
          .from(knowledgeQuizItems)
          .innerJoin(
            knowledgeArticleVersions,
            eq(knowledgeArticleVersions.id, knowledgeQuizItems.articleVersionId),
          )
          .innerJoin(
            knowledgeArticles,
            eq(knowledgeArticles.id, knowledgeArticleVersions.articleId),
          )
          .where(
            and(
              eq(knowledgeArticleVersions.id, input.articleVersionId),
              eq(knowledgeQuizItems.id, input.quizItemId),
              eq(knowledgeArticleVersions.reviewState, 'approved'),
              isNotNull(knowledgeArticleVersions.publishedAt),
              eq(knowledgeQuizItems.reviewState, 'approved'),
            ),
          )
          .limit(1),
      'Failed to load published Knowledge quiz item',
    );

    const row = rows[0];
    if (!row) return null;
    if (
      row.riskTier === 'tier_3' &&
      (!row.versionHumanReviewed || !row.quizHumanReviewed)
    ) {
      return null;
    }

    return {
      articleId: row.articleId,
      articleVersionId: row.articleVersionId,
      riskTier: row.riskTier as PublishedKnowledgeQuizEvaluationRow['riskTier'],
      quizItemId: row.quizItemId,
      options: row.options,
      correctOptionId: row.correctOptionId,
    };
  }
}
