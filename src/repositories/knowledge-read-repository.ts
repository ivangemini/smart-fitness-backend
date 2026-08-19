import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';

import {
  KNOWLEDGE_SCHEMA_VERSION,
  knowledgeArticleSchema,
  knowledgeArticleVersionSchema,
  knowledgeClaimSchema,
  knowledgeQuizItemSchema,
  knowledgeQuizOptionSchema,
  knowledgeSourceSchema,
  type KnowledgePublicationCandidate,
} from '../modules/knowledge/index.js';
import {
  knowledgeArticles,
  knowledgeArticleVersionConcepts,
  knowledgeArticleVersions,
  knowledgeClaims,
  knowledgeClaimSources,
  knowledgeQuizItemClaims,
  knowledgeQuizItemConcepts,
  knowledgeQuizItems,
  knowledgeSources,
} from '../schema/knowledge/index.js';
import { BaseRepository } from './base.js';

const PUBLISHED_SCAN_LIMIT = 500;

export class KnowledgeReadRepository extends BaseRepository {
  async listPublishedCandidates(input: {
    locale: 'en' | 'ru';
    limit?: number;
  }): Promise<KnowledgePublicationCandidate[]> {
    const limit = Math.min(Math.max(input.limit ?? 100, 1), 200);
    const rows = await this.execute(
      () =>
        this.db
          .select({ article: knowledgeArticles, version: knowledgeArticleVersions })
          .from(knowledgeArticleVersions)
          .innerJoin(
            knowledgeArticles,
            eq(knowledgeArticles.id, knowledgeArticleVersions.articleId),
          )
          .where(
            and(
              eq(knowledgeArticleVersions.locale, input.locale),
              eq(knowledgeArticleVersions.reviewState, 'approved'),
              isNotNull(knowledgeArticleVersions.publishedAt),
            ),
          )
          .orderBy(
            desc(knowledgeArticleVersions.publishedAt),
            desc(knowledgeArticleVersions.version),
            desc(knowledgeArticleVersions.id),
          )
          .limit(PUBLISHED_SCAN_LIMIT),
      'Failed to load published Knowledge versions',
    );

    const selected = [] as typeof rows;
    const seenArticles = new Set<string>();
    for (const row of rows) {
      if (seenArticles.has(row.article.id)) continue;
      seenArticles.add(row.article.id);
      selected.push(row);
      if (selected.length >= limit) break;
    }

    return Promise.all(
      selected.map((row) => this.loadCandidate(row.article, row.version)),
    );
  }

  async getPublishedCandidateBySlug(input: {
    slug: string;
    locale: 'en' | 'ru';
  }): Promise<KnowledgePublicationCandidate | null> {
    const rows = await this.execute(
      () =>
        this.db
          .select({ article: knowledgeArticles, version: knowledgeArticleVersions })
          .from(knowledgeArticleVersions)
          .innerJoin(
            knowledgeArticles,
            eq(knowledgeArticles.id, knowledgeArticleVersions.articleId),
          )
          .where(
            and(
              eq(knowledgeArticles.slug, input.slug),
              eq(knowledgeArticleVersions.locale, input.locale),
              eq(knowledgeArticleVersions.reviewState, 'approved'),
              isNotNull(knowledgeArticleVersions.publishedAt),
            ),
          )
          .orderBy(
            desc(knowledgeArticleVersions.version),
            desc(knowledgeArticleVersions.publishedAt),
            desc(knowledgeArticleVersions.id),
          )
          .limit(1),
      'Failed to load published Knowledge article',
    );

    const row = rows[0];
    return row ? this.loadCandidate(row.article, row.version) : null;
  }

  private async loadCandidate(
    articleRow: typeof knowledgeArticles.$inferSelect,
    versionRow: typeof knowledgeArticleVersions.$inferSelect,
  ): Promise<KnowledgePublicationCandidate> {
    const conceptRows = await this.execute(
      () =>
        this.db
          .select({ conceptId: knowledgeArticleVersionConcepts.conceptId })
          .from(knowledgeArticleVersionConcepts)
          .where(
            eq(
              knowledgeArticleVersionConcepts.articleVersionId,
              versionRow.id,
            ),
          ),
      'Failed to load Knowledge article concepts',
    );

    const claimRows = await this.execute(
      () =>
        this.db
          .select()
          .from(knowledgeClaims)
          .where(eq(knowledgeClaims.articleVersionId, versionRow.id)),
      'Failed to load Knowledge claims',
    );
    const claimIds = claimRows.map((claim) => claim.id);
    const claimSourceRows =
      claimIds.length === 0
        ? []
        : await this.execute(
            () =>
              this.db
                .select({
                  claimId: knowledgeClaimSources.claimId,
                  source: knowledgeSources,
                })
                .from(knowledgeClaimSources)
                .innerJoin(
                  knowledgeSources,
                  eq(knowledgeSources.id, knowledgeClaimSources.sourceId),
                )
                .where(inArray(knowledgeClaimSources.claimId, claimIds)),
            'Failed to load Knowledge claim evidence',
          );

    const sourceIdsByClaim = new Map<string, string[]>();
    const sourceById = new Map<string, (typeof claimSourceRows)[number]['source']>();
    for (const row of claimSourceRows) {
      sourceIdsByClaim.set(row.claimId, [
        ...(sourceIdsByClaim.get(row.claimId) ?? []),
        row.source.id,
      ]);
      sourceById.set(row.source.id, row.source);
    }

    const quizRows = await this.execute(
      () =>
        this.db
          .select()
          .from(knowledgeQuizItems)
          .where(eq(knowledgeQuizItems.articleVersionId, versionRow.id)),
      'Failed to load Knowledge quiz items',
    );
    const quizIds = quizRows.map((item) => item.id);
    const quizClaimRows =
      quizIds.length === 0
        ? []
        : await this.execute(
            () =>
              this.db
                .select()
                .from(knowledgeQuizItemClaims)
                .where(inArray(knowledgeQuizItemClaims.quizItemId, quizIds)),
            'Failed to load Knowledge quiz claim links',
          );
    const quizConceptRows =
      quizIds.length === 0
        ? []
        : await this.execute(
            () =>
              this.db
                .select()
                .from(knowledgeQuizItemConcepts)
                .where(inArray(knowledgeQuizItemConcepts.quizItemId, quizIds)),
            'Failed to load Knowledge quiz concept links',
          );

    const claimIdsByQuiz = new Map<string, string[]>();
    for (const row of quizClaimRows) {
      claimIdsByQuiz.set(row.quizItemId, [
        ...(claimIdsByQuiz.get(row.quizItemId) ?? []),
        row.claimId,
      ]);
    }
    const conceptIdsByQuiz = new Map<string, string[]>();
    for (const row of quizConceptRows) {
      conceptIdsByQuiz.set(row.quizItemId, [
        ...(conceptIdsByQuiz.get(row.quizItemId) ?? []),
        row.conceptId,
      ]);
    }

    return {
      article: knowledgeArticleSchema.parse({
        schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
        id: articleRow.id,
        slug: articleRow.slug,
        primaryConceptId: articleRow.primaryConceptId,
        category: articleRow.category,
        format: articleRow.format,
        riskTier: articleRow.riskTier,
        createdAt: articleRow.createdAt.toISOString(),
      }),
      version: knowledgeArticleVersionSchema.parse({
        schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
        id: versionRow.id,
        articleId: versionRow.articleId,
        locale: versionRow.locale,
        conceptIds: conceptRows.map((row) => row.conceptId),
        version: versionRow.version,
        title: versionRow.title,
        summary: versionRow.summary,
        bodyMarkdown: versionRow.bodyMarkdown,
        reviewState: versionRow.reviewState,
        humanReviewed: versionRow.humanReviewed,
        createdAt: versionRow.createdAt.toISOString(),
        publishedAt: versionRow.publishedAt?.toISOString() ?? null,
      }),
      claims: claimRows.map((claim) =>
        knowledgeClaimSchema.parse({
          schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
          id: claim.id,
          articleVersionId: claim.articleVersionId,
          text: claim.text,
          evidenceStrength: claim.evidenceStrength,
          reviewState: claim.reviewState,
          sourceIds: sourceIdsByClaim.get(claim.id) ?? [],
          humanReviewed: claim.humanReviewed,
        }),
      ),
      sources: [...sourceById.values()].map((source) =>
        knowledgeSourceSchema.parse({
          schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
          id: source.id,
          sourceType: source.sourceType,
          title: source.title,
          publisher: source.publisher,
          publishedAt: source.sourcePublishedAt?.toISOString() ?? null,
          url: source.url,
          doi: source.doi,
          allowlisted: source.allowlisted,
        }),
      ),
      quizItems: quizRows.map((item) =>
        knowledgeQuizItemSchema.parse({
          schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
          id: item.id,
          articleVersionId: item.articleVersionId,
          conceptIds: conceptIdsByQuiz.get(item.id) ?? [],
          claimIds: claimIdsByQuiz.get(item.id) ?? [],
          questionType: item.questionType,
          question: item.question,
          options: knowledgeQuizOptionSchema.array().length(4).parse(item.options),
          correctOptionId: item.correctOptionId,
          reviewState: item.reviewState,
          humanReviewed: item.humanReviewed,
        }),
      ),
    };
  }
}
