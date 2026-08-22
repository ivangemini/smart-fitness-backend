import { and, desc, eq, inArray, isNull } from 'drizzle-orm';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  knowledgeArticles,
  knowledgeArticleVersions,
  knowledgeClaims,
  knowledgeClaimSources,
  knowledgeQuizItems,
  knowledgeSources,
} from '../../schema/knowledge/index.js';
import {
  recordAdminAuditEvent,
  type AdminPrincipal,
} from './access-control.js';

export type AdminKnowledgeReviewItem = {
  versionId: string;
  articleId: string;
  slug: string;
  locale: string;
  version: number;
  riskTier: string;
  reviewState: string;
  humanReviewed: boolean;
  publishedAt: string | null;
  createdAt: string;
  claimCount: number;
  unapprovedClaimCount: number;
  quizItemCount: number;
  unapprovedQuizItemCount: number;
  sourceCount: number;
  nonAllowlistedSourceCount: number;
};

export type AdminKnowledgeSourceItem = {
  id: string;
  sourceType: string;
  title: string;
  publisher: string;
  url: string | null;
  doi: string | null;
  allowlisted: boolean;
  createdAt: string;
};

const countBy = (values: readonly string[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
};

export class AdminKnowledgeControlService {
  constructor(private readonly db: Database) {}

  async listReviewQueue(limit: number) {
    const rows = await this.db
      .select({
        version: knowledgeArticleVersions,
        article: knowledgeArticles,
      })
      .from(knowledgeArticleVersions)
      .innerJoin(
        knowledgeArticles,
        eq(knowledgeArticles.id, knowledgeArticleVersions.articleId),
      )
      .where(isNull(knowledgeArticleVersions.publishedAt))
      .orderBy(
        desc(knowledgeArticleVersions.createdAt),
        desc(knowledgeArticleVersions.id),
      )
      .limit(limit);

    const versionIds = rows.map(({ version }) => version.id);
    if (versionIds.length === 0) {
      return {
        schemaVersion: 1 as const,
        generatedAt: new Date().toISOString(),
        items: [] as AdminKnowledgeReviewItem[],
      };
    }

    const [claims, quizzes] = await Promise.all([
      this.db
        .select({
          id: knowledgeClaims.id,
          articleVersionId: knowledgeClaims.articleVersionId,
          reviewState: knowledgeClaims.reviewState,
          humanReviewed: knowledgeClaims.humanReviewed,
        })
        .from(knowledgeClaims)
        .where(inArray(knowledgeClaims.articleVersionId, versionIds)),
      this.db
        .select({
          id: knowledgeQuizItems.id,
          articleVersionId: knowledgeQuizItems.articleVersionId,
          reviewState: knowledgeQuizItems.reviewState,
          humanReviewed: knowledgeQuizItems.humanReviewed,
        })
        .from(knowledgeQuizItems)
        .where(inArray(knowledgeQuizItems.articleVersionId, versionIds)),
    ]);

    const claimIds = claims.map((claim) => claim.id);
    const sourceLinks =
      claimIds.length === 0
        ? []
        : await this.db
            .select({
              claimId: knowledgeClaimSources.claimId,
              sourceId: knowledgeClaimSources.sourceId,
              allowlisted: knowledgeSources.allowlisted,
            })
            .from(knowledgeClaimSources)
            .innerJoin(
              knowledgeSources,
              eq(knowledgeSources.id, knowledgeClaimSources.sourceId),
            )
            .where(inArray(knowledgeClaimSources.claimId, claimIds));

    const claimVersion = new Map(
      claims.map((claim) => [claim.id, claim.articleVersionId]),
    );
    const claimCounts = countBy(claims.map((claim) => claim.articleVersionId));
    const unapprovedClaimCounts = countBy(
      claims
        .filter(
          (claim) => claim.reviewState !== 'approved' || !claim.humanReviewed,
        )
        .map((claim) => claim.articleVersionId),
    );
    const quizCounts = countBy(quizzes.map((quiz) => quiz.articleVersionId));
    const unapprovedQuizCounts = countBy(
      quizzes
        .filter(
          (quiz) => quiz.reviewState !== 'approved' || !quiz.humanReviewed,
        )
        .map((quiz) => quiz.articleVersionId),
    );
    const sourceIdsByVersion = new Map<string, Set<string>>();
    const nonAllowlistedIdsByVersion = new Map<string, Set<string>>();
    for (const link of sourceLinks) {
      const versionId = claimVersion.get(link.claimId);
      if (!versionId) continue;
      const sourceIds = sourceIdsByVersion.get(versionId) ?? new Set<string>();
      sourceIds.add(link.sourceId);
      sourceIdsByVersion.set(versionId, sourceIds);
      if (!link.allowlisted) {
        const blocked =
          nonAllowlistedIdsByVersion.get(versionId) ?? new Set<string>();
        blocked.add(link.sourceId);
        nonAllowlistedIdsByVersion.set(versionId, blocked);
      }
    }

    const items: AdminKnowledgeReviewItem[] = rows.map(
      ({ version, article }) => ({
        versionId: version.id,
        articleId: article.id,
        slug: article.slug,
        locale: version.locale,
        version: version.version,
        riskTier: article.riskTier,
        reviewState: version.reviewState,
        humanReviewed: version.humanReviewed,
        publishedAt: version.publishedAt?.toISOString() ?? null,
        createdAt: version.createdAt.toISOString(),
        claimCount: claimCounts.get(version.id) ?? 0,
        unapprovedClaimCount: unapprovedClaimCounts.get(version.id) ?? 0,
        quizItemCount: quizCounts.get(version.id) ?? 0,
        unapprovedQuizItemCount: unapprovedQuizCounts.get(version.id) ?? 0,
        sourceCount: sourceIdsByVersion.get(version.id)?.size ?? 0,
        nonAllowlistedSourceCount:
          nonAllowlistedIdsByVersion.get(version.id)?.size ?? 0,
      }),
    );

    return {
      schemaVersion: 1 as const,
      generatedAt: new Date().toISOString(),
      items,
    };
  }

  async listSources(limit: number) {
    const rows = await this.db
      .select()
      .from(knowledgeSources)
      .orderBy(knowledgeSources.allowlisted, desc(knowledgeSources.createdAt))
      .limit(limit);
    return {
      schemaVersion: 1 as const,
      generatedAt: new Date().toISOString(),
      sources: rows.map((source): AdminKnowledgeSourceItem => ({
        id: source.id,
        sourceType: source.sourceType,
        title: source.title,
        publisher: source.publisher,
        url: source.url,
        doi: source.doi,
        allowlisted: source.allowlisted,
        createdAt: source.createdAt.toISOString(),
      })),
    };
  }

  async reviewVersion(input: {
    actor: AdminPrincipal;
    requestId: string;
    versionId: string;
    decision: 'approve' | 'reject';
  }) {
    return this.db.transaction(async (tx) => {
      const [version] = await tx
        .select()
        .from(knowledgeArticleVersions)
        .where(eq(knowledgeArticleVersions.id, input.versionId))
        .limit(1)
        .for('update');
      if (!version) {
        throw new AppError(
          404,
          'ADMIN_KNOWLEDGE_VERSION_NOT_FOUND',
          'Knowledge version not found',
        );
      }
      if (version.publishedAt) {
        throw new AppError(
          409,
          'ADMIN_KNOWLEDGE_PUBLISHED_IMMUTABLE',
          'Published Knowledge versions cannot be reviewed again',
        );
      }
      if (version.reviewState !== 'review_ready') {
        throw new AppError(
          409,
          'ADMIN_KNOWLEDGE_VERSION_NOT_REVIEW_READY',
          'Only review-ready Knowledge versions can be approved or rejected',
        );
      }

      const nextState = input.decision === 'approve' ? 'approved' : 'rejected';
      const [updated] = await tx
        .update(knowledgeArticleVersions)
        .set({
          reviewState: nextState,
          humanReviewed: true,
        })
        .where(
          and(
            eq(knowledgeArticleVersions.id, version.id),
            eq(knowledgeArticleVersions.reviewState, 'review_ready'),
            isNull(knowledgeArticleVersions.publishedAt),
          ),
        )
        .returning();
      if (!updated) {
        throw new AppError(
          409,
          'ADMIN_KNOWLEDGE_VERSION_STALE',
          'Knowledge version changed before review was applied',
        );
      }

      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: `knowledge.version.${input.decision}`,
        targetType: 'knowledge_article_version',
        targetId: version.id,
        requestId: input.requestId,
        metadata: {
          articleId: version.articleId,
          locale: version.locale,
          version: version.version,
          fromState: version.reviewState,
          toState: nextState,
        },
      });

      return {
        ok: true as const,
        versionId: version.id,
        reviewState: nextState,
      };
    });
  }

  async publishVersion(input: {
    actor: AdminPrincipal;
    requestId: string;
    versionId: string;
  }) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          version: knowledgeArticleVersions,
          article: knowledgeArticles,
        })
        .from(knowledgeArticleVersions)
        .innerJoin(
          knowledgeArticles,
          eq(knowledgeArticles.id, knowledgeArticleVersions.articleId),
        )
        .where(eq(knowledgeArticleVersions.id, input.versionId))
        .limit(1)
        .for('update');
      if (!row) {
        throw new AppError(
          404,
          'ADMIN_KNOWLEDGE_VERSION_NOT_FOUND',
          'Knowledge version not found',
        );
      }
      const { version, article } = row;
      if (version.publishedAt) {
        return {
          ok: true as const,
          versionId: version.id,
          publishedAt: version.publishedAt.toISOString(),
          replayed: true as const,
        };
      }
      if (version.reviewState !== 'approved' || !version.humanReviewed) {
        throw new AppError(
          409,
          'ADMIN_KNOWLEDGE_VERSION_NOT_APPROVED',
          'Knowledge version requires completed human approval before publication',
        );
      }

      const claims = await tx
        .select()
        .from(knowledgeClaims)
        .where(eq(knowledgeClaims.articleVersionId, version.id));
      const blockedClaims = claims.filter(
        (claim) => claim.reviewState !== 'approved' || !claim.humanReviewed,
      );
      if (blockedClaims.length > 0) {
        throw new AppError(
          409,
          'ADMIN_KNOWLEDGE_CLAIMS_NOT_APPROVED',
          'All Knowledge claims require completed human approval before publication',
        );
      }

      const quizzes = await tx
        .select()
        .from(knowledgeQuizItems)
        .where(eq(knowledgeQuizItems.articleVersionId, version.id));
      const blockedQuizzes = quizzes.filter(
        (quiz) => quiz.reviewState !== 'approved' || !quiz.humanReviewed,
      );
      if (blockedQuizzes.length > 0) {
        throw new AppError(
          409,
          'ADMIN_KNOWLEDGE_QUIZ_NOT_APPROVED',
          'All Knowledge quiz items require completed human approval before publication',
        );
      }

      const claimIds = claims.map((claim) => claim.id);
      const sources =
        claimIds.length === 0
          ? []
          : await tx
              .select({
                claimId: knowledgeClaimSources.claimId,
                sourceId: knowledgeSources.id,
                allowlisted: knowledgeSources.allowlisted,
              })
              .from(knowledgeClaimSources)
              .innerJoin(
                knowledgeSources,
                eq(knowledgeSources.id, knowledgeClaimSources.sourceId),
              )
              .where(inArray(knowledgeClaimSources.claimId, claimIds));

      const sourceCountByClaim = countBy(
        sources.map((source) => source.claimId),
      );
      if (
        claims.some((claim) => (sourceCountByClaim.get(claim.id) ?? 0) === 0)
      ) {
        throw new AppError(
          409,
          'ADMIN_KNOWLEDGE_CLAIM_EVIDENCE_MISSING',
          'Every Knowledge claim requires at least one evidence source before publication',
        );
      }
      if (sources.some((source) => !source.allowlisted)) {
        throw new AppError(
          409,
          'ADMIN_KNOWLEDGE_SOURCE_NOT_ALLOWLISTED',
          'All Knowledge evidence sources must be allowlisted before publication',
        );
      }

      const now = new Date();
      const [published] = await tx
        .update(knowledgeArticleVersions)
        .set({ publishedAt: now })
        .where(
          and(
            eq(knowledgeArticleVersions.id, version.id),
            eq(knowledgeArticleVersions.reviewState, 'approved'),
            eq(knowledgeArticleVersions.humanReviewed, true),
            isNull(knowledgeArticleVersions.publishedAt),
          ),
        )
        .returning({ id: knowledgeArticleVersions.id });
      if (!published) {
        throw new AppError(
          409,
          'ADMIN_KNOWLEDGE_VERSION_STALE',
          'Knowledge version changed before publication',
        );
      }

      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: 'knowledge.version.publish',
        targetType: 'knowledge_article_version',
        targetId: version.id,
        requestId: input.requestId,
        metadata: {
          articleId: article.id,
          locale: version.locale,
          version: version.version,
          riskTier: article.riskTier,
          claimCount: claims.length,
          quizItemCount: quizzes.length,
          sourceCount: new Set(sources.map((source) => source.sourceId)).size,
        },
      });

      return {
        ok: true as const,
        versionId: version.id,
        publishedAt: now.toISOString(),
        replayed: false as const,
      };
    });
  }

  async setSourceAllowlisted(input: {
    actor: AdminPrincipal;
    requestId: string;
    sourceId: string;
    allowlisted: boolean;
  }) {
    return this.db.transaction(async (tx) => {
      const [source] = await tx
        .select()
        .from(knowledgeSources)
        .where(eq(knowledgeSources.id, input.sourceId))
        .limit(1)
        .for('update');
      if (!source) {
        throw new AppError(
          404,
          'ADMIN_KNOWLEDGE_SOURCE_NOT_FOUND',
          'Knowledge source not found',
        );
      }
      if (source.allowlisted === input.allowlisted) {
        return {
          ok: true as const,
          sourceId: source.id,
          allowlisted: source.allowlisted,
          replayed: true as const,
        };
      }

      await tx
        .update(knowledgeSources)
        .set({ allowlisted: input.allowlisted })
        .where(eq(knowledgeSources.id, source.id));
      await recordAdminAuditEvent(tx, {
        actor: input.actor,
        action: input.allowlisted
          ? 'knowledge.source.allowlist'
          : 'knowledge.source.unallowlist',
        targetType: 'knowledge_source',
        targetId: source.id,
        requestId: input.requestId,
        metadata: {
          sourceType: source.sourceType,
          publisher: source.publisher,
          fromAllowlisted: source.allowlisted,
          toAllowlisted: input.allowlisted,
        },
      });

      return {
        ok: true as const,
        sourceId: source.id,
        allowlisted: input.allowlisted,
        replayed: false as const,
      };
    });
  }
}
