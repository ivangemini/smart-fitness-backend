import { and, asc, eq, isNull } from 'drizzle-orm';

import {
  assertNonEmptyString,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import {
  knowledgeArticles,
  knowledgeArticleVersions,
  knowledgeLearningStates,
} from '../schema/knowledge/index.js';
import { users } from '../schema/users.js';
import { DataAccessExportRepositoryBase } from './data-access-export-repository-base.js';

export const DATA_ACCESS_EXPORT_MAX_KNOWLEDGE_LEARNING_STATES = 500 as const;

export type DataAccessExportKnowledgeLearningRecord = {
  articleId: string;
  articleVersionId: string;
  slug: string;
  locale: string;
  version: number;
  readAt: Date;
  understoodAt: Date | null;
  understoodQuizItemIds: readonly string[];
};

export class DataAccessExportKnowledgeLearningRepository extends DataAccessExportRepositoryBase {
  async loadForUser(
    userId: string,
  ): Promise<readonly DataAccessExportKnowledgeLearningRecord[] | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');

    return this.execute(
      () =>
        this.inDataAccessExportSnapshot(async (transaction) => {
          const [owner] = await transaction
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.id, ownerUserId), isNull(users.deletedAt)))
            .limit(1);
          if (!owner) return null;

          const rows = await transaction
            .select({
              articleId: knowledgeLearningStates.articleId,
              articleVersionId: knowledgeLearningStates.articleVersionId,
              slug: knowledgeArticles.slug,
              locale: knowledgeArticleVersions.locale,
              version: knowledgeArticleVersions.version,
              readAt: knowledgeLearningStates.readAt,
              understoodAt: knowledgeLearningStates.understoodAt,
              understoodQuizItemIds:
                knowledgeLearningStates.understoodQuizItemIds,
            })
            .from(knowledgeLearningStates)
            .innerJoin(
              knowledgeArticles,
              eq(knowledgeArticles.id, knowledgeLearningStates.articleId),
            )
            .innerJoin(
              knowledgeArticleVersions,
              eq(
                knowledgeArticleVersions.id,
                knowledgeLearningStates.articleVersionId,
              ),
            )
            .where(eq(knowledgeLearningStates.userId, ownerUserId))
            .orderBy(
              asc(knowledgeLearningStates.articleId),
              asc(knowledgeArticleVersions.locale),
              asc(knowledgeArticleVersions.version),
              asc(knowledgeLearningStates.articleVersionId),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_KNOWLEDGE_LEARNING_STATES + 1);

          if (rows.length > DATA_ACCESS_EXPORT_MAX_KNOWLEDGE_LEARNING_STATES) {
            throw new ValidationRepositoryError(
              'Data export Knowledge learning-state limit exceeded',
              {
                maxKnowledgeLearningStates:
                  DATA_ACCESS_EXPORT_MAX_KNOWLEDGE_LEARNING_STATES,
              },
            );
          }
          return rows;
        }),
      'Failed to load data export Knowledge learning-state projection',
    );
  }
}
