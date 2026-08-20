import {
  and,
  count,
  countDistinct,
  eq,
  gte,
  isNotNull,
  isNull,
  max,
} from 'drizzle-orm';

import type { Database } from '../db/client.js';
import {
  knowledgeArticles,
  knowledgeArticleVersions,
  knowledgeClaims,
  knowledgeConcepts,
  knowledgeLearningStates,
  knowledgeQuizItems,
  knowledgeSources,
} from '../schema/knowledge/index.js';
import type { AdminCountByKey } from './admin-operations.js';

export type AdminKnowledgeOperationsSnapshot = {
  concepts: {
    total: number;
    categoryCounts: AdminCountByKey[];
  };
  articles: {
    total: number;
    categoryCounts: AdminCountByKey[];
    formatCounts: AdminCountByKey[];
    riskTierCounts: AdminCountByKey[];
  };
  versions: {
    total: number;
    published: number;
    approvedUnpublished: number;
    latestCreatedAt: Date | null;
    localeCounts: AdminCountByKey[];
    reviewStateCounts: AdminCountByKey[];
    tier3PublishedWithoutHumanReview: number;
  };
  sources: {
    total: number;
    allowlisted: number;
    sourceTypeCounts: AdminCountByKey[];
  };
  claims: {
    total: number;
    reviewStateCounts: AdminCountByKey[];
    evidenceStrengthCounts: AdminCountByKey[];
  };
  quizItems: {
    total: number;
    reviewStateCounts: AdminCountByKey[];
    questionTypeCounts: AdminCountByKey[];
  };
  learning: {
    totalStates: number;
    uniqueLearners: number;
    readsLast7Days: number;
    understoodTotal: number;
    understoodLast7Days: number;
    latestActivityAt: Date | null;
  };
};

const countValue = (value: unknown): number => Number(value ?? 0);

const normalizeCounts = (
  rows: readonly { key: string; value: unknown }[],
): AdminCountByKey[] =>
  rows
    .map((row) => ({ key: row.key, count: countValue(row.value) }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );

export const getAdminKnowledgeOperationsSnapshot = async (
  db: Database,
  now = new Date(),
): Promise<AdminKnowledgeOperationsSnapshot> => {
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const [
    conceptTotalRows,
    conceptCategoryRows,
    articleTotalRows,
    articleCategoryRows,
    articleFormatRows,
    articleRiskTierRows,
    versionTotalRows,
    publishedVersionRows,
    approvedUnpublishedRows,
    latestVersionRows,
    versionLocaleRows,
    versionReviewStateRows,
    tier3IntegrityRows,
    sourceTotalRows,
    allowlistedSourceRows,
    sourceTypeRows,
    claimTotalRows,
    claimReviewStateRows,
    claimEvidenceStrengthRows,
    quizTotalRows,
    quizReviewStateRows,
    quizQuestionTypeRows,
    learningTotalRows,
    learningUserRows,
    learningRecentReadRows,
    learningUnderstoodRows,
    learningRecentUnderstoodRows,
    learningLatestRows,
  ] = await Promise.all([
    db.select({ value: count() }).from(knowledgeConcepts),
    db
      .select({ key: knowledgeConcepts.category, value: count() })
      .from(knowledgeConcepts)
      .groupBy(knowledgeConcepts.category),
    db.select({ value: count() }).from(knowledgeArticles),
    db
      .select({ key: knowledgeArticles.category, value: count() })
      .from(knowledgeArticles)
      .groupBy(knowledgeArticles.category),
    db
      .select({ key: knowledgeArticles.format, value: count() })
      .from(knowledgeArticles)
      .groupBy(knowledgeArticles.format),
    db
      .select({ key: knowledgeArticles.riskTier, value: count() })
      .from(knowledgeArticles)
      .groupBy(knowledgeArticles.riskTier),
    db.select({ value: count() }).from(knowledgeArticleVersions),
    db
      .select({ value: count() })
      .from(knowledgeArticleVersions)
      .where(isNotNull(knowledgeArticleVersions.publishedAt)),
    db
      .select({ value: count() })
      .from(knowledgeArticleVersions)
      .where(
        and(
          eq(knowledgeArticleVersions.reviewState, 'approved'),
          isNull(knowledgeArticleVersions.publishedAt),
        ),
      ),
    db
      .select({ value: max(knowledgeArticleVersions.createdAt) })
      .from(knowledgeArticleVersions),
    db
      .select({ key: knowledgeArticleVersions.locale, value: count() })
      .from(knowledgeArticleVersions)
      .groupBy(knowledgeArticleVersions.locale),
    db
      .select({ key: knowledgeArticleVersions.reviewState, value: count() })
      .from(knowledgeArticleVersions)
      .groupBy(knowledgeArticleVersions.reviewState),
    db
      .select({ value: count() })
      .from(knowledgeArticleVersions)
      .innerJoin(
        knowledgeArticles,
        eq(knowledgeArticleVersions.articleId, knowledgeArticles.id),
      )
      .where(
        and(
          eq(knowledgeArticles.riskTier, 'tier_3'),
          isNotNull(knowledgeArticleVersions.publishedAt),
          eq(knowledgeArticleVersions.humanReviewed, false),
        ),
      ),
    db.select({ value: count() }).from(knowledgeSources),
    db
      .select({ value: count() })
      .from(knowledgeSources)
      .where(eq(knowledgeSources.allowlisted, true)),
    db
      .select({ key: knowledgeSources.sourceType, value: count() })
      .from(knowledgeSources)
      .groupBy(knowledgeSources.sourceType),
    db.select({ value: count() }).from(knowledgeClaims),
    db
      .select({ key: knowledgeClaims.reviewState, value: count() })
      .from(knowledgeClaims)
      .groupBy(knowledgeClaims.reviewState),
    db
      .select({ key: knowledgeClaims.evidenceStrength, value: count() })
      .from(knowledgeClaims)
      .groupBy(knowledgeClaims.evidenceStrength),
    db.select({ value: count() }).from(knowledgeQuizItems),
    db
      .select({ key: knowledgeQuizItems.reviewState, value: count() })
      .from(knowledgeQuizItems)
      .groupBy(knowledgeQuizItems.reviewState),
    db
      .select({ key: knowledgeQuizItems.questionType, value: count() })
      .from(knowledgeQuizItems)
      .groupBy(knowledgeQuizItems.questionType),
    db.select({ value: count() }).from(knowledgeLearningStates),
    db
      .select({ value: countDistinct(knowledgeLearningStates.userId) })
      .from(knowledgeLearningStates),
    db
      .select({ value: count() })
      .from(knowledgeLearningStates)
      .where(gte(knowledgeLearningStates.readAt, sevenDaysAgo)),
    db
      .select({ value: count() })
      .from(knowledgeLearningStates)
      .where(isNotNull(knowledgeLearningStates.understoodAt)),
    db
      .select({ value: count() })
      .from(knowledgeLearningStates)
      .where(gte(knowledgeLearningStates.understoodAt, sevenDaysAgo)),
    db
      .select({ value: max(knowledgeLearningStates.updatedAt) })
      .from(knowledgeLearningStates),
  ]);

  return {
    concepts: {
      total: countValue(conceptTotalRows[0]?.value),
      categoryCounts: normalizeCounts(conceptCategoryRows),
    },
    articles: {
      total: countValue(articleTotalRows[0]?.value),
      categoryCounts: normalizeCounts(articleCategoryRows),
      formatCounts: normalizeCounts(articleFormatRows),
      riskTierCounts: normalizeCounts(articleRiskTierRows),
    },
    versions: {
      total: countValue(versionTotalRows[0]?.value),
      published: countValue(publishedVersionRows[0]?.value),
      approvedUnpublished: countValue(approvedUnpublishedRows[0]?.value),
      latestCreatedAt: latestVersionRows[0]?.value ?? null,
      localeCounts: normalizeCounts(versionLocaleRows),
      reviewStateCounts: normalizeCounts(versionReviewStateRows),
      tier3PublishedWithoutHumanReview: countValue(
        tier3IntegrityRows[0]?.value,
      ),
    },
    sources: {
      total: countValue(sourceTotalRows[0]?.value),
      allowlisted: countValue(allowlistedSourceRows[0]?.value),
      sourceTypeCounts: normalizeCounts(sourceTypeRows),
    },
    claims: {
      total: countValue(claimTotalRows[0]?.value),
      reviewStateCounts: normalizeCounts(claimReviewStateRows),
      evidenceStrengthCounts: normalizeCounts(claimEvidenceStrengthRows),
    },
    quizItems: {
      total: countValue(quizTotalRows[0]?.value),
      reviewStateCounts: normalizeCounts(quizReviewStateRows),
      questionTypeCounts: normalizeCounts(quizQuestionTypeRows),
    },
    learning: {
      totalStates: countValue(learningTotalRows[0]?.value),
      uniqueLearners: countValue(learningUserRows[0]?.value),
      readsLast7Days: countValue(learningRecentReadRows[0]?.value),
      understoodTotal: countValue(learningUnderstoodRows[0]?.value),
      understoodLast7Days: countValue(learningRecentUnderstoodRows[0]?.value),
      latestActivityAt: learningLatestRows[0]?.value ?? null,
    },
  };
};
