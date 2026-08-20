import type {
  KnowledgeEditorialArticleDraft,
  KnowledgeEditorialClaimVerification,
  KnowledgeEditorialEvidencePack,
  KnowledgeEditorialQuizDraft,
  KnowledgeEditorialQuizValidation,
} from './editorial-contracts.js';

export type KnowledgeEditorialReadinessIssueCode =
  | 'primary_concept_missing'
  | 'duplicate_concept'
  | 'required_section_missing'
  | 'source_not_allowlisted'
  | 'excerpt_source_missing'
  | 'claim_source_missing'
  | 'claim_source_has_no_excerpt'
  | 'claim_verification_missing'
  | 'claim_verification_duplicate'
  | 'claim_verification_unknown'
  | 'claim_unsupported'
  | 'claim_verification_source_mismatch'
  | 'quiz_claim_missing'
  | 'quiz_concept_missing'
  | 'quiz_validation_missing'
  | 'quiz_validation_duplicate'
  | 'quiz_validation_unknown'
  | 'quiz_invalid';

export type KnowledgeEditorialReadinessIssue = {
  code: KnowledgeEditorialReadinessIssueCode;
  referenceId?: string;
};

export type KnowledgeEditorialReadinessDecision =
  | {
      status: 'review_ready';
      humanReviewRequired: boolean;
      issues: [];
    }
  | {
      status: 'blocked';
      humanReviewRequired: boolean;
      issues: KnowledgeEditorialReadinessIssue[];
    };

const uniqueIssues = (issues: KnowledgeEditorialReadinessIssue[]) => {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.code}:${issue.referenceId ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const evaluateKnowledgeEditorialReadiness = (input: {
  evidencePack: KnowledgeEditorialEvidencePack;
  draft: KnowledgeEditorialArticleDraft;
  claimVerifications: readonly KnowledgeEditorialClaimVerification[];
  quizDraft: KnowledgeEditorialQuizDraft;
  quizValidations: readonly KnowledgeEditorialQuizValidation[];
}): KnowledgeEditorialReadinessDecision => {
  const {
    evidencePack,
    draft,
    claimVerifications,
    quizDraft,
    quizValidations,
  } = input;
  const issues: KnowledgeEditorialReadinessIssue[] = [];
  let humanReviewRequired = evidencePack.riskTier === 'tier_3';

  if (!evidencePack.conceptIds.includes(evidencePack.primaryConceptId)) {
    issues.push({ code: 'primary_concept_missing' });
  }
  if (
    new Set(evidencePack.conceptIds).size !== evidencePack.conceptIds.length
  ) {
    issues.push({ code: 'duplicate_concept' });
  }
  const draftSectionKinds = new Set(
    draft.sections.map((section) => section.kind),
  );
  for (const requiredSection of evidencePack.requiredSections) {
    if (!draftSectionKinds.has(requiredSection)) {
      issues.push({
        code: 'required_section_missing',
        referenceId: requiredSection,
      });
    }
  }

  const sourceById = new Map(
    evidencePack.sources.map((source) => [source.id, source]),
  );
  const excerptSourceIds = new Set(
    evidencePack.excerpts.map((excerpt) => excerpt.sourceId),
  );
  for (const source of evidencePack.sources) {
    if (!source.allowlisted) {
      issues.push({ code: 'source_not_allowlisted', referenceId: source.id });
    }
  }
  for (const excerpt of evidencePack.excerpts) {
    if (!sourceById.has(excerpt.sourceId)) {
      issues.push({ code: 'excerpt_source_missing', referenceId: excerpt.id });
    }
  }

  const claimById = new Map(draft.claims.map((claim) => [claim.id, claim]));
  for (const claim of draft.claims) {
    for (const sourceId of claim.sourceIds) {
      if (!sourceById.has(sourceId)) {
        issues.push({ code: 'claim_source_missing', referenceId: claim.id });
      } else if (!excerptSourceIds.has(sourceId)) {
        issues.push({
          code: 'claim_source_has_no_excerpt',
          referenceId: claim.id,
        });
      }
    }
  }

  const verificationsByClaim = new Map<
    string,
    KnowledgeEditorialClaimVerification[]
  >();
  for (const verification of claimVerifications) {
    if (!claimById.has(verification.claimId)) {
      issues.push({
        code: 'claim_verification_unknown',
        referenceId: verification.claimId,
      });
      continue;
    }
    verificationsByClaim.set(verification.claimId, [
      ...(verificationsByClaim.get(verification.claimId) ?? []),
      verification,
    ]);
  }
  for (const claim of draft.claims) {
    const verifications = verificationsByClaim.get(claim.id) ?? [];
    if (verifications.length === 0) {
      issues.push({
        code: 'claim_verification_missing',
        referenceId: claim.id,
      });
      continue;
    }
    if (verifications.length > 1) {
      issues.push({
        code: 'claim_verification_duplicate',
        referenceId: claim.id,
      });
      continue;
    }
    const verification = verifications[0]!;
    if (verification.verdict === 'unsupported') {
      issues.push({ code: 'claim_unsupported', referenceId: claim.id });
    }
    if (verification.verdict === 'needs_human_review') {
      humanReviewRequired = true;
    }
    if (
      verification.supportingSourceIds.some(
        (sourceId) => !claim.sourceIds.includes(sourceId),
      )
    ) {
      issues.push({
        code: 'claim_verification_source_mismatch',
        referenceId: claim.id,
      });
    }
  }

  const quizIds = new Set(quizDraft.items.map((item) => item.id));
  for (const item of quizDraft.items) {
    for (const claimId of item.claimIds) {
      if (!claimById.has(claimId)) {
        issues.push({ code: 'quiz_claim_missing', referenceId: item.id });
      }
    }
    for (const conceptId of item.conceptIds) {
      if (!evidencePack.conceptIds.includes(conceptId)) {
        issues.push({ code: 'quiz_concept_missing', referenceId: item.id });
      }
    }
  }

  const validationsByQuiz = new Map<
    string,
    KnowledgeEditorialQuizValidation[]
  >();
  for (const validation of quizValidations) {
    if (!quizIds.has(validation.quizItemId)) {
      issues.push({
        code: 'quiz_validation_unknown',
        referenceId: validation.quizItemId,
      });
      continue;
    }
    validationsByQuiz.set(validation.quizItemId, [
      ...(validationsByQuiz.get(validation.quizItemId) ?? []),
      validation,
    ]);
  }
  for (const item of quizDraft.items) {
    const validations = validationsByQuiz.get(item.id) ?? [];
    if (validations.length === 0) {
      issues.push({
        code: 'quiz_validation_missing',
        referenceId: item.id,
      });
      continue;
    }
    if (validations.length > 1) {
      issues.push({
        code: 'quiz_validation_duplicate',
        referenceId: item.id,
      });
      continue;
    }
    const validation = validations[0]!;
    if (validation.verdict === 'invalid') {
      issues.push({ code: 'quiz_invalid', referenceId: item.id });
    }
    if (validation.verdict === 'needs_human_review') {
      humanReviewRequired = true;
    }
  }

  const finalIssues = uniqueIssues(issues);
  return finalIssues.length === 0
    ? { status: 'review_ready', humanReviewRequired, issues: [] }
    : { status: 'blocked', humanReviewRequired, issues: finalIssues };
};
