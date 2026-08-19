import type {
  KnowledgeArticle,
  KnowledgeArticleVersion,
  KnowledgeClaim,
  KnowledgeQuizItem,
  KnowledgeSource,
} from './contracts.js';

export type KnowledgePublicationIssueCode =
  | 'article_version_mismatch'
  | 'article_primary_concept_missing'
  | 'article_version_not_approved'
  | 'tier_3_version_requires_human_review'
  | 'claim_missing'
  | 'claim_not_approved'
  | 'tier_3_claim_requires_human_review'
  | 'claim_source_missing'
  | 'source_not_allowlisted'
  | 'quiz_missing'
  | 'quiz_not_approved'
  | 'tier_3_quiz_requires_human_review'
  | 'quiz_claim_missing'
  | 'quiz_claim_not_approved'
  | 'quiz_correct_option_invalid';

export type KnowledgePublicationIssue = {
  code: KnowledgePublicationIssueCode;
  referenceId?: string;
};

export type KnowledgePublicationCandidate = {
  article: KnowledgeArticle;
  version: KnowledgeArticleVersion;
  claims: readonly KnowledgeClaim[];
  sources: readonly KnowledgeSource[];
  quizItems: readonly KnowledgeQuizItem[];
};

export type KnowledgePublicationDecision =
  | { publishable: true; issues: [] }
  | { publishable: false; issues: KnowledgePublicationIssue[] };

const uniqueIssues = (issues: KnowledgePublicationIssue[]) => {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.code}:${issue.referenceId ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const evaluateKnowledgePublication = (
  candidate: KnowledgePublicationCandidate,
): KnowledgePublicationDecision => {
  const { article, claims, quizItems, sources, version } = candidate;
  const issues: KnowledgePublicationIssue[] = [];

  if (version.articleId !== article.id) {
    issues.push({
      code: 'article_version_mismatch',
      referenceId: version.id,
    });
  }
  if (!version.conceptIds.includes(article.primaryConceptId)) {
    issues.push({
      code: 'article_primary_concept_missing',
      referenceId: version.id,
    });
  }
  if (version.reviewState !== 'approved') {
    issues.push({
      code: 'article_version_not_approved',
      referenceId: version.id,
    });
  }
  if (article.riskTier === 'tier_3' && !version.humanReviewed) {
    issues.push({
      code: 'tier_3_version_requires_human_review',
      referenceId: version.id,
    });
  }

  const articleClaims = claims.filter(
    (claim) => claim.articleVersionId === version.id,
  );
  if (articleClaims.length === 0) {
    issues.push({ code: 'claim_missing', referenceId: version.id });
  }

  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const approvedClaimIds = new Set<string>();

  for (const claim of articleClaims) {
    if (claim.reviewState !== 'approved') {
      issues.push({ code: 'claim_not_approved', referenceId: claim.id });
    } else {
      approvedClaimIds.add(claim.id);
    }

    if (article.riskTier === 'tier_3' && !claim.humanReviewed) {
      issues.push({
        code: 'tier_3_claim_requires_human_review',
        referenceId: claim.id,
      });
    }

    if (claim.sourceIds.length === 0) {
      issues.push({ code: 'claim_source_missing', referenceId: claim.id });
      continue;
    }
    for (const sourceId of claim.sourceIds) {
      const source = sourceById.get(sourceId);
      if (!source) {
        issues.push({ code: 'claim_source_missing', referenceId: claim.id });
      } else if (!source.allowlisted) {
        issues.push({ code: 'source_not_allowlisted', referenceId: source.id });
      }
    }
  }

  const articleQuizItems = quizItems.filter(
    (item) => item.articleVersionId === version.id,
  );
  if (articleQuizItems.length === 0) {
    issues.push({ code: 'quiz_missing', referenceId: version.id });
  }

  for (const item of articleQuizItems) {
    if (item.reviewState !== 'approved') {
      issues.push({ code: 'quiz_not_approved', referenceId: item.id });
    }
    if (article.riskTier === 'tier_3' && !item.humanReviewed) {
      issues.push({
        code: 'tier_3_quiz_requires_human_review',
        referenceId: item.id,
      });
    }

    const optionIds = new Set(item.options.map((option) => option.id));
    if (!optionIds.has(item.correctOptionId)) {
      issues.push({
        code: 'quiz_correct_option_invalid',
        referenceId: item.id,
      });
    }

    if (item.claimIds.length === 0) {
      issues.push({ code: 'quiz_claim_missing', referenceId: item.id });
    }
    for (const claimId of item.claimIds) {
      const claim = articleClaims.find(
        (candidateClaim) => candidateClaim.id === claimId,
      );
      if (!claim) {
        issues.push({ code: 'quiz_claim_missing', referenceId: item.id });
      } else if (!approvedClaimIds.has(claimId)) {
        issues.push({ code: 'quiz_claim_not_approved', referenceId: item.id });
      }
    }
  }

  const finalIssues = uniqueIssues(issues);
  return finalIssues.length === 0
    ? { publishable: true, issues: [] }
    : { publishable: false, issues: finalIssues };
};
