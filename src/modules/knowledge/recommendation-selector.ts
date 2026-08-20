import type { KnowledgeLearningState } from './learning-state.js';
import {
  evaluateKnowledgePublication,
  type KnowledgePublicationCandidate,
} from './publication.js';
import type { PublishedKnowledgeArticleSummary } from './reader-contracts.js';
import {
  KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
  knowledgeRecommendationSelectionInputSchema,
  knowledgeRecommendationSelectionResultSchema,
  type KnowledgeNormalizedFinding,
  type KnowledgeRecommendationRule,
  type KnowledgeRecommendationSelectionResult,
} from './recommendation-contracts.js';

const LEARNING_RELEVANCE = {
  read: 0,
  unseen: 1,
  refresh: 2,
} as const;

type Match = {
  article: PublishedKnowledgeArticleSummary;
  finding: KnowledgeNormalizedFinding;
  rule: KnowledgeRecommendationRule;
  learningRank: number;
};

const emptyResult = (): KnowledgeRecommendationSelectionResult => ({
  schemaVersion: KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
  recommendations: [],
});

const ruleMatchesFinding = (
  rule: KnowledgeRecommendationRule,
  finding: KnowledgeNormalizedFinding,
): boolean =>
  rule.status === 'active' &&
  rule.findingCode === finding.findingCode &&
  finding.findingPolicyVersion >= rule.minFindingPolicyVersion &&
  (rule.maxFindingPolicyVersion === null ||
    finding.findingPolicyVersion <= rule.maxFindingPolicyVersion);

export const getKnowledgeRecommendationTargetArticleIds = (
  input: unknown,
): string[] => {
  const parsed = knowledgeRecommendationSelectionInputSchema.safeParse(input);
  if (!parsed.success) return [];

  const ids = parsed.data.rules
    .filter((rule) => rule.locales.includes(parsed.data.locale))
    .filter((rule) =>
      parsed.data.findings.some((finding) => ruleMatchesFinding(rule, finding)),
    )
    .map((rule) => rule.articleId);
  return [...new Set(ids)].sort();
};

const toPublishedSummary = (
  candidate: KnowledgePublicationCandidate,
): PublishedKnowledgeArticleSummary | null => {
  if (!candidate.version.publishedAt) return null;
  if (!evaluateKnowledgePublication(candidate).publishable) return null;

  return {
    schemaVersion: candidate.version.schemaVersion,
    articleId: candidate.article.id,
    articleVersionId: candidate.version.id,
    slug: candidate.article.slug,
    locale: candidate.version.locale,
    version: candidate.version.version,
    primaryConceptId: candidate.article.primaryConceptId,
    conceptIds: [...candidate.version.conceptIds],
    category: candidate.article.category,
    format: candidate.article.format,
    riskTier: candidate.article.riskTier,
    title: candidate.version.title,
    summary: candidate.version.summary,
    publishedAt: candidate.version.publishedAt,
  };
};

const ruleAcceptsCandidate = (
  rule: KnowledgeRecommendationRule,
  candidate: KnowledgePublicationCandidate,
  locale: 'en' | 'ru',
): boolean => {
  if (candidate.article.id !== rule.articleId) return false;
  if (candidate.version.locale !== locale || !rule.locales.includes(locale)) {
    return false;
  }
  if (!rule.allowedRiskTiers.includes(candidate.article.riskTier)) return false;
  if (
    rule.pinnedArticleVersionId !== null &&
    rule.pinnedArticleVersionId !== candidate.version.id
  ) {
    return false;
  }
  if (
    rule.minArticleVersion !== null &&
    candidate.version.version < rule.minArticleVersion
  ) {
    return false;
  }
  if (
    rule.maxArticleVersion !== null &&
    candidate.version.version > rule.maxArticleVersion
  ) {
    return false;
  }
  return true;
};

const learningRankFor = (
  states: readonly KnowledgeLearningState[],
  candidate: KnowledgePublicationCandidate,
): number | null => {
  const exact = states.filter(
    (state) =>
      state.articleVersionId === candidate.version.id &&
      state.locale === candidate.version.locale,
  );
  if (exact.length > 1) return null;

  const current = exact[0];
  if (current) {
    if (
      current.state === 'understood' ||
      current.evidenceState === 'understood'
    ) {
      return null;
    }
    if (current.state === 'read' && current.evidenceState === 'read') {
      return LEARNING_RELEVANCE.read;
    }
    if (current.state === 'unseen' && current.evidenceState === null) {
      return LEARNING_RELEVANCE.unseen;
    }
    return null;
  }

  const refreshUseful = states.some(
    (state) =>
      state.articleId === candidate.article.id &&
      state.locale === candidate.version.locale &&
      state.state === 'refresh_useful' &&
      state.latestArticleVersionId === candidate.version.id,
  );
  return refreshUseful ? LEARNING_RELEVANCE.refresh : LEARNING_RELEVANCE.unseen;
};

const deliveryPolicyAllows = (
  rule: KnowledgeRecommendationRule,
  articleVersionId: string,
  deliveryHistory: readonly {
    articleVersionId: string;
    deliveredAt: string;
  }[],
  nowMs: number,
): boolean => {
  const ages = deliveryHistory
    .filter((delivery) => delivery.articleVersionId === articleVersionId)
    .map((delivery) => (nowMs - Date.parse(delivery.deliveredAt)) / 1_000);

  if (ages.some((ageSeconds) => ageSeconds < 0)) return false;
  if (
    rule.cooldownSeconds > 0 &&
    ages.some((ageSeconds) => ageSeconds <= rule.cooldownSeconds)
  ) {
    return false;
  }

  const deliveriesInWindow = ages.filter(
    (ageSeconds) => ageSeconds <= rule.deliveryWindowSeconds,
  ).length;
  return deliveriesInWindow < rule.maxDeliveriesPerWindow;
};

const compareMatches = (left: Match, right: Match): number => {
  if (left.finding.priority !== right.finding.priority) {
    return right.finding.priority - left.finding.priority;
  }
  if (left.rule.priority !== right.rule.priority) {
    return right.rule.priority - left.rule.priority;
  }
  if (left.learningRank !== right.learningRank) {
    return right.learningRank - left.learningRank;
  }
  const articleCompare = left.article.articleId.localeCompare(
    right.article.articleId,
  );
  if (articleCompare !== 0) return articleCompare;
  const versionCompare = left.article.articleVersionId.localeCompare(
    right.article.articleVersionId,
  );
  if (versionCompare !== 0) return versionCompare;
  const ruleCompare = left.rule.ruleId.localeCompare(right.rule.ruleId);
  if (ruleCompare !== 0) return ruleCompare;
  return left.finding.findingId.localeCompare(right.finding.findingId);
};

export const selectKnowledgeRecommendations = (
  input: unknown,
  candidates: readonly KnowledgePublicationCandidate[],
): KnowledgeRecommendationSelectionResult => {
  const parsed = knowledgeRecommendationSelectionInputSchema.safeParse(input);
  if (!parsed.success) return emptyResult();
  const snapshot = parsed.data;
  const nowMs = Date.parse(snapshot.now);

  const candidateByArticleId = new Map<string, KnowledgePublicationCandidate>();
  const ambiguousArticleIds = new Set<string>();
  for (const candidate of candidates) {
    if (candidateByArticleId.has(candidate.article.id)) {
      ambiguousArticleIds.add(candidate.article.id);
      continue;
    }
    candidateByArticleId.set(candidate.article.id, candidate);
  }

  const matches: Match[] = [];
  for (const finding of snapshot.findings) {
    for (const rule of snapshot.rules) {
      if (!ruleMatchesFinding(rule, finding)) continue;
      if (ambiguousArticleIds.has(rule.articleId)) continue;
      const candidate = candidateByArticleId.get(rule.articleId);
      if (
        !candidate ||
        !ruleAcceptsCandidate(rule, candidate, snapshot.locale)
      ) {
        continue;
      }
      const article = toPublishedSummary(candidate);
      if (!article) continue;
      const learningRank = learningRankFor(snapshot.learningStates, candidate);
      if (learningRank === null) continue;
      if (
        !deliveryPolicyAllows(
          rule,
          candidate.version.id,
          snapshot.deliveryHistory,
          nowMs,
        )
      ) {
        continue;
      }
      matches.push({ article, finding, rule, learningRank });
    }
  }

  matches.sort(compareMatches);
  const grouped = new Map<string, Match[]>();
  for (const match of matches) {
    const key = match.article.articleVersionId;
    grouped.set(key, [...(grouped.get(key) ?? []), match]);
  }

  const recommendations = [...grouped.values()]
    .map((group) => {
      group.sort(compareMatches);
      const best = group[0];
      if (!best) return null;
      const reasonFindingCodes = [
        ...new Set(group.map((match) => match.finding.findingCode)),
      ].slice(0, 8);
      return {
        schemaVersion: KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
        article: best.article,
        reasonFindingCodes,
      };
    })
    .filter((value): value is NonNullable<typeof value> => value !== null)
    .sort((left, right) => {
      const leftBest = grouped.get(left.article.articleVersionId)?.[0];
      const rightBest = grouped.get(right.article.articleVersionId)?.[0];
      if (!leftBest || !rightBest) return 0;
      return compareMatches(leftBest, rightBest);
    })
    .slice(0, snapshot.limit);

  return knowledgeRecommendationSelectionResultSchema.parse({
    schemaVersion: KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
    recommendations,
  });
};
