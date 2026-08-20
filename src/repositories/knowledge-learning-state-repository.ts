import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import {
  knowledgeArticles,
  knowledgeArticleVersions,
  knowledgeLearningStates,
} from '../schema/knowledge/index.js';
import { BaseRepository } from './base.js';

export type KnowledgeLearningStateRecord =
  typeof knowledgeLearningStates.$inferSelect;

export type KnowledgeArticleVersionMetadata = {
  article: typeof knowledgeArticles.$inferSelect;
  version: typeof knowledgeArticleVersions.$inferSelect;
};

export type KnowledgeLearningStateWithMetadata = {
  state: KnowledgeLearningStateRecord;
  article: typeof knowledgeArticles.$inferSelect;
  version: typeof knowledgeArticleVersions.$inferSelect;
};

export class KnowledgeLearningStateRepository extends BaseRepository {
  async getForUserVersion(
    userId: string,
    articleVersionId: string,
  ): Promise<KnowledgeLearningStateRecord | null> {
    const rows = await this.execute(
      () =>
        this.db
          .select()
          .from(knowledgeLearningStates)
          .where(
            and(
              eq(knowledgeLearningStates.userId, userId),
              eq(knowledgeLearningStates.articleVersionId, articleVersionId),
            ),
          )
          .limit(1),
      'Failed to load Knowledge learning state',
    );
    return rows[0] ?? null;
  }

  async getArticleVersionMetadata(
    articleVersionId: string,
  ): Promise<KnowledgeArticleVersionMetadata | null> {
    const rows = await this.execute(
      () =>
        this.db
          .select({
            article: knowledgeArticles,
            version: knowledgeArticleVersions,
          })
          .from(knowledgeArticleVersions)
          .innerJoin(
            knowledgeArticles,
            eq(knowledgeArticles.id, knowledgeArticleVersions.articleId),
          )
          .where(eq(knowledgeArticleVersions.id, articleVersionId))
          .limit(1),
      'Failed to load Knowledge article-version metadata',
    );
    return rows[0] ?? null;
  }

  async listForUser(
    userId: string,
    limit = 200,
  ): Promise<KnowledgeLearningStateWithMetadata[]> {
    const boundedLimit = Math.min(Math.max(limit, 1), 500);
    return this.execute(
      () =>
        this.db
          .select({
            state: knowledgeLearningStates,
            article: knowledgeArticles,
            version: knowledgeArticleVersions,
          })
          .from(knowledgeLearningStates)
          .innerJoin(
            knowledgeArticleVersions,
            eq(
              knowledgeArticleVersions.id,
              knowledgeLearningStates.articleVersionId,
            ),
          )
          .innerJoin(
            knowledgeArticles,
            eq(knowledgeArticles.id, knowledgeLearningStates.articleId),
          )
          .where(eq(knowledgeLearningStates.userId, userId))
          .orderBy(
            desc(knowledgeLearningStates.updatedAt),
            desc(knowledgeLearningStates.articleVersionId),
          )
          .limit(boundedLimit),
      'Failed to list Knowledge learning states',
    );
  }

  async markRead(input: {
    userId: string;
    articleId: string;
    articleVersionId: string;
    now: Date;
  }): Promise<KnowledgeLearningStateRecord> {
    await this.execute(
      () =>
        this.db
          .insert(knowledgeLearningStates)
          .values({
            userId: input.userId,
            articleId: input.articleId,
            articleVersionId: input.articleVersionId,
            readAt: input.now,
            createdAt: input.now,
            updatedAt: input.now,
          })
          .onConflictDoNothing({
            target: [
              knowledgeLearningStates.userId,
              knowledgeLearningStates.articleVersionId,
            ],
          }),
      'Failed to mark Knowledge article read',
    );

    const row = await this.getForUserVersion(
      input.userId,
      input.articleVersionId,
    );
    if (!row || row.articleId !== input.articleId) {
      throw new Error('Knowledge learning-state identity mismatch');
    }
    return row;
  }

  async markUnderstood(input: {
    userId: string;
    articleId: string;
    articleVersionId: string;
    quizItemIds: readonly string[];
    now: Date;
  }): Promise<KnowledgeLearningStateRecord | null> {
    await this.execute(
      () =>
        this.db
          .update(knowledgeLearningStates)
          .set({
            understoodAt: input.now,
            understoodQuizItemIds: [...input.quizItemIds],
            revision: sql`${knowledgeLearningStates.revision} + 1`,
            updatedAt: input.now,
          })
          .where(
            and(
              eq(knowledgeLearningStates.userId, input.userId),
              eq(knowledgeLearningStates.articleId, input.articleId),
              eq(
                knowledgeLearningStates.articleVersionId,
                input.articleVersionId,
              ),
              isNull(knowledgeLearningStates.understoodAt),
            ),
          ),
      'Failed to mark Knowledge article understood',
    );

    return this.getForUserVersion(input.userId, input.articleVersionId);
  }
}
