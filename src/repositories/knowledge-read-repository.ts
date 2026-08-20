import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';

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

type ArticleVersionPair = {
  article: typeof knowledgeArticles.$inferSelect;
  version: typeof knowledgeArticleVersions.$inferSelect;
};

const append = <T>(map: Map<string, T[]>, key: string, value: T): void => {
  map.set(key, [...(map.get(key) ?? []), value]);
};

export class KnowledgeReadRepository extends BaseRepository {
  async listPublishedCandidates(input: {
    locale: 'en' | 'ru';
    limit?: number;
  }): Promise<KnowledgePublicationCandidate[]> {
    const limit = Math.min(
      Math.max(input.limit ?? 100, 1),
      PUBLISHED_SCAN_LIMIT,
    );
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

    const selected: ArticleVersionPair[] = [];
    const seenArticles = new Set<string>();
    for (const row of rows) {
      if (seenArticles.has(row.article.id)) continue;
      seenArticles.add(row.article.id);
      selected.push(row);
      if (selected.length >= limit) break;
    }

    return this.loadCandidates(selected);
  }

  async listPublishedCandidatesByArticleIds(input: {
    articleIds: readonly string[];
    locale: 'en' | 'ru';
  }): Promise<KnowledgePublicationCandidate[]> {
    const articleIds = [...new Set(input.articleIds)];
    if (articleIds.length === 0) return [];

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
          .where(
            and(
              inArray(knowledgeArticles.id, articleIds),
              eq(knowledgeArticleVersions.locale, input.locale),
              eq(knowledgeArticleVersions.reviewState, 'approved'),
              isNotNull(knowledgeArticleVersions.publishedAt),
            ),
          )
          .orderBy(
            asc(knowledgeArticles.id),
            desc(knowledgeArticleVersions.version),
            desc(knowledgeArticleVersions.publishedAt),
            desc(knowledgeArticleVersions.id),
          ),
      'Failed to load published Knowledge articles by identity',
    );

    const selected: ArticleVersionPair[] = [];
    const seenArticles = new Set<string>();
    for (const row of rows) {
      if (seenArticles.has(row.article.id)) continue;
      seenArticles.add(row.article.id);
      selected.push(row);
    }
    return this.loadCandidates(selected);
  }

  async getPublishedCandidateBySlug(input: {
    slug: string;
    locale: 'en' | 'ru';
  }): Promise<KnowledgePublicationCandidate | null> {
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

    const candidates = await this.loadCandidates(rows);
    return candidates[0] ?? null;
  }

  private async loadCandidates(
    pairs: readonly ArticleVersionPair[],
  ): Promise<KnowledgePublicationCandidate[]> {
    if (pairs.length === 0) return [];

    const versionIds = pairs.map((pair) => pair.version.id);
    const conceptRows = await this.execute(
      () =>
        this.db
          .select()
          .from(knowledgeArticleVersionConcepts)
          .where(
            inArray(
              knowledgeArticleVersionConcepts.articleVersionId,
              versionIds,
            ),
          ),
      'Failed to load Knowledge article concepts',
    );
    const claimRows = await this.execute(
      () =>
        this.db
          .select()
          .from(knowledgeClaims)
          .where(inArray(knowledgeClaims.articleVersionId, versionIds)),
      'Failed to load Knowledge claims',
    );
    const quizRows = await this.execute(
      () =>
        this.db
          .select()
          .from(knowledgeQuizItems)
          .where(inArray(knowledgeQuizItems.articleVersionId, versionIds)),
      'Failed to load Knowledge quiz items',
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

    const conceptIdsByVersion = new Map<string, string[]>();
    for (const row of conceptRows) {
      append(conceptIdsByVersion, row.articleVersionId, row.conceptId);
    }

    const claimsByVersion = new Map<string, (typeof claimRows)[number][]>();
    for (const claim of claimRows) {
      append(claimsByVersion, claim.articleVersionId, claim);
    }

    const sourceIdsByClaim = new Map<string, string[]>();
    const sourceById = new Map<
      string,
      (typeof claimSourceRows)[number]['source']
    >();
    for (const row of claimSourceRows) {
      append(sourceIdsByClaim, row.claimId, row.source.id);
      sourceById.set(row.source.id, row.source);
    }

    const quizByVersion = new Map<string, (typeof quizRows)[number][]>();
    for (const item of quizRows) {
      append(quizByVersion, item.articleVersionId, item);
    }

    const claimIdsByQuiz = new Map<string, string[]>();
    for (const row of quizClaimRows) {
      append(claimIdsByQuiz, row.quizItemId, row.claimId);
    }
    const conceptIdsByQuiz = new Map<string, string[]>();
    for (const row of quizConceptRows) {
      append(conceptIdsByQuiz, row.quizItemId, row.conceptId);
    }

    return pairs.map(({ article, version }) => {
      const claims = claimsByVersion.get(version.id) ?? [];
      const quizzes = quizByVersion.get(version.id) ?? [];
      const relevantSourceIds = new Set(
        claims.flatMap((claim) => sourceIdsByClaim.get(claim.id) ?? []),
      );

      return {
        article: knowledgeArticleSchema.parse({
          schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
          id: article.id,
          slug: article.slug,
          primaryConceptId: article.primaryConceptId,
          category: article.category,
          format: article.format,
          riskTier: article.riskTier,
          createdAt: article.createdAt.toISOString(),
        }),
        version: knowledgeArticleVersionSchema.parse({
          schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
          id: version.id,
          articleId: version.articleId,
          locale: version.locale,
          conceptIds: conceptIdsByVersion.get(version.id) ?? [],
          version: version.version,
          title: version.title,
          summary: version.summary,
          bodyMarkdown: version.bodyMarkdown,
          reviewState: version.reviewState,
          humanReviewed: version.humanReviewed,
          createdAt: version.createdAt.toISOString(),
          publishedAt: version.publishedAt?.toISOString() ?? null,
        }),
        claims: claims.map((claim) =>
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
        sources: [...relevantSourceIds].map((sourceId) => {
          const source = sourceById.get(sourceId);
          if (!source) {
            throw new Error(`Missing Knowledge source ${sourceId}`);
          }
          return knowledgeSourceSchema.parse({
            schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
            id: source.id,
            sourceType: source.sourceType,
            title: source.title,
            publisher: source.publisher,
            publishedAt: source.sourcePublishedAt?.toISOString() ?? null,
            url: source.url,
            doi: source.doi,
            allowlisted: source.allowlisted,
          });
        }),
        quizItems: quizzes.map((item) =>
          knowledgeQuizItemSchema.parse({
            schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
            id: item.id,
            articleVersionId: item.articleVersionId,
            conceptIds: conceptIdsByQuiz.get(item.id) ?? [],
            claimIds: claimIdsByQuiz.get(item.id) ?? [],
            questionType: item.questionType,
            question: item.question,
            options: knowledgeQuizOptionSchema
              .array()
              .length(4)
              .parse(item.options),
            correctOptionId: item.correctOptionId,
            reviewState: item.reviewState,
            humanReviewed: item.humanReviewed,
          }),
        ),
      };
    });
  }
}
