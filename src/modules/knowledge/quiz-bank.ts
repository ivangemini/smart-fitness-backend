import { z } from 'zod';

import {
  knowledgeQuizItemSchema,
  knowledgeRiskTierSchema,
  type KnowledgeClaim,
  type KnowledgeQuizItem,
} from './contracts.js';
import {
  evaluateKnowledgePublication,
  type KnowledgePublicationCandidate,
  type KnowledgePublicationDecision,
} from './publication.js';

export const KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION =
  'knowledge-quiz-bank-v1' as const;

export const knowledgeQuizBankIssueCodeSchema = z.enum([
  'quiz_item_invalid',
  'wrong_article_version',
  'duplicate_quiz_item',
  'duplicate_question',
  'duplicate_claim',
  'claim_missing',
  'claim_wrong_article_version',
  'claim_not_approved',
  'quiz_not_approved',
  'tier_3_human_review_required',
]);

export const knowledgeQuizBankIssueSchema = z
  .object({
    code: knowledgeQuizBankIssueCodeSchema,
    quizItemId: z.string().uuid().nullable(),
    claimId: z.string().uuid().nullable(),
  })
  .strict();

export const knowledgeQuizBankDecisionSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION),
    status: z.enum(['eligible', 'blocked']),
    issues: z.array(knowledgeQuizBankIssueSchema),
  })
  .strict();

export const knowledgeQuizPresentationOptionSchema = z
  .object({
    id: z.string().trim().min(1).max(16),
    label: z.string().trim().min(1).max(500),
  })
  .strict();

export const knowledgeQuizPresentationItemSchema = z
  .object({
    id: z.string().uuid(),
    articleVersionId: z.string().uuid(),
    conceptIds: z.array(z.string().trim().min(1).max(80)).min(1).max(8),
    questionType: z.enum([
      'recall',
      'understanding',
      'application',
      'misconception',
    ]),
    question: z.string().trim().min(1).max(1_000),
    options: z.array(knowledgeQuizPresentationOptionSchema).length(4),
  })
  .strict();

export const knowledgeQuizEvaluationSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION),
    quizItemId: z.string().uuid(),
    articleVersionId: z.string().uuid(),
    selectedOptionId: z.string().trim().min(1).max(16),
    correct: z.boolean(),
    feedback: z.string().trim().min(1).max(1_000),
  })
  .strict();

export type KnowledgeQuizBankIssue = z.infer<
  typeof knowledgeQuizBankIssueSchema
>;
export type KnowledgeQuizBankDecision = z.infer<
  typeof knowledgeQuizBankDecisionSchema
>;
export type KnowledgeQuizPresentationItem = z.infer<
  typeof knowledgeQuizPresentationItemSchema
>;
export type KnowledgeQuizEvaluation = z.infer<
  typeof knowledgeQuizEvaluationSchema
>;

export type KnowledgeQuizBankInput = {
  articleVersionId: string;
  riskTier: z.infer<typeof knowledgeRiskTierSchema>;
  claims: readonly KnowledgeClaim[];
  quizItems: readonly unknown[];
};

const eligibleKnowledgeQuizBankMarker: unique symbol = Symbol(
  'eligibleKnowledgeQuizBank',
);
const eligibleKnowledgeQuizBankItems = new WeakMap<
  object,
  readonly KnowledgeQuizItem[]
>();

export type KnowledgeEligibleQuizBank = {
  readonly [eligibleKnowledgeQuizBankMarker]: true;
  readonly articleVersionId: string;
  readonly riskTier: z.infer<typeof knowledgeRiskTierSchema>;
};

export type KnowledgeQuizBankPreparation = {
  publicationDecision: KnowledgePublicationDecision;
  quizDecision: KnowledgeQuizBankDecision;
  bank: KnowledgeEligibleQuizBank | null;
};

const normalizeQuestion = (value: string): string =>
  value.trim().toLocaleLowerCase('en-US').replace(/\s+/g, ' ');

const stableIssueSort = (
  left: KnowledgeQuizBankIssue,
  right: KnowledgeQuizBankIssue,
): number =>
  `${left.quizItemId ?? ''}:${left.claimId ?? ''}:${left.code}`.localeCompare(
    `${right.quizItemId ?? ''}:${right.claimId ?? ''}:${right.code}`,
  );

export const evaluateKnowledgeQuizBank = (
  input: KnowledgeQuizBankInput,
): KnowledgeQuizBankDecision => {
  const issues: KnowledgeQuizBankIssue[] = [];
  const claimById = new Map<string, KnowledgeClaim>();

  for (const claim of input.claims) {
    if (claimById.has(claim.id)) {
      issues.push({
        code: 'duplicate_claim',
        quizItemId: null,
        claimId: claim.id,
      });
      continue;
    }
    claimById.set(claim.id, claim);
  }

  const seenItemIds = new Set<string>();
  const seenQuestions = new Set<string>();

  for (const rawItem of input.quizItems) {
    const parsed = knowledgeQuizItemSchema.safeParse(rawItem);
    if (!parsed.success) {
      issues.push({
        code: 'quiz_item_invalid',
        quizItemId: null,
        claimId: null,
      });
      continue;
    }

    const item = parsed.data;

    if (item.articleVersionId !== input.articleVersionId) {
      issues.push({
        code: 'wrong_article_version',
        quizItemId: item.id,
        claimId: null,
      });
    }

    if (seenItemIds.has(item.id)) {
      issues.push({
        code: 'duplicate_quiz_item',
        quizItemId: item.id,
        claimId: null,
      });
    } else {
      seenItemIds.add(item.id);
    }

    const normalizedQuestion = normalizeQuestion(item.question);
    if (seenQuestions.has(normalizedQuestion)) {
      issues.push({
        code: 'duplicate_question',
        quizItemId: item.id,
        claimId: null,
      });
    } else {
      seenQuestions.add(normalizedQuestion);
    }

    if (item.reviewState !== 'approved') {
      issues.push({
        code: 'quiz_not_approved',
        quizItemId: item.id,
        claimId: null,
      });
    }

    if (input.riskTier === 'tier_3' && !item.humanReviewed) {
      issues.push({
        code: 'tier_3_human_review_required',
        quizItemId: item.id,
        claimId: null,
      });
    }

    for (const claimId of item.claimIds) {
      const claim = claimById.get(claimId);
      if (!claim) {
        issues.push({ code: 'claim_missing', quizItemId: item.id, claimId });
        continue;
      }

      if (claim.articleVersionId !== input.articleVersionId) {
        issues.push({
          code: 'claim_wrong_article_version',
          quizItemId: item.id,
          claimId,
        });
      }
      if (claim.reviewState !== 'approved') {
        issues.push({
          code: 'claim_not_approved',
          quizItemId: item.id,
          claimId,
        });
      }
      if (input.riskTier === 'tier_3' && !claim.humanReviewed) {
        issues.push({
          code: 'tier_3_human_review_required',
          quizItemId: item.id,
          claimId,
        });
      }
    }
  }

  issues.sort(stableIssueSort);
  return {
    schemaVersion: KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION,
    status: issues.length === 0 ? 'eligible' : 'blocked',
    issues,
  };
};

const freezeQuizItem = (item: KnowledgeQuizItem): KnowledgeQuizItem => {
  const clone = knowledgeQuizItemSchema.parse(item);
  for (const option of clone.options) {
    Object.freeze(option);
  }
  Object.freeze(clone.options);
  Object.freeze(clone.claimIds);
  Object.freeze(clone.conceptIds);
  Object.freeze(clone);
  return clone;
};

const getEligibleKnowledgeQuizBankItems = (
  bank: KnowledgeEligibleQuizBank,
): readonly KnowledgeQuizItem[] | null => {
  if (typeof bank !== 'object' || bank === null || !Object.isFrozen(bank)) {
    return null;
  }
  return eligibleKnowledgeQuizBankItems.get(bank) ?? null;
};

export const prepareKnowledgeQuizBank = (
  candidate: KnowledgePublicationCandidate,
): KnowledgeQuizBankPreparation => {
  const publicationDecision = evaluateKnowledgePublication(candidate);
  const quizDecision = evaluateKnowledgeQuizBank({
    articleVersionId: candidate.version.id,
    riskTier: candidate.article.riskTier,
    claims: candidate.claims,
    quizItems: candidate.quizItems,
  });

  if (!publicationDecision.publishable || quizDecision.status !== 'eligible') {
    return { publicationDecision, quizDecision, bank: null };
  }

  const items = candidate.quizItems.map(freezeQuizItem);
  Object.freeze(items);

  const bank: KnowledgeEligibleQuizBank = {
    [eligibleKnowledgeQuizBankMarker]: true,
    articleVersionId: candidate.version.id,
    riskTier: candidate.article.riskTier,
  };
  Object.freeze(bank);
  eligibleKnowledgeQuizBankItems.set(bank, items);

  return {
    publicationDecision,
    quizDecision,
    bank,
  };
};

const questionTypeOrder: Record<KnowledgeQuizItem['questionType'], number> = {
  recall: 0,
  understanding: 1,
  application: 2,
  misconception: 3,
};

const toPresentationItem = (
  item: KnowledgeQuizItem,
): KnowledgeQuizPresentationItem => ({
  id: item.id,
  articleVersionId: item.articleVersionId,
  conceptIds: [...item.conceptIds],
  questionType: item.questionType,
  question: item.question,
  options: item.options.map((option) => ({
    id: option.id,
    label: option.label,
  })),
});

export const assembleKnowledgeQuiz = (input: {
  bank: KnowledgeEligibleQuizBank;
  maxItems?: number;
}): readonly KnowledgeQuizPresentationItem[] => {
  const items = getEligibleKnowledgeQuizBankItems(input.bank);
  if (!items) {
    return [];
  }

  const maxItems = Math.min(Math.max(input.maxItems ?? 8, 1), 20);
  return items
    .slice()
    .sort(
      (left, right) =>
        questionTypeOrder[left.questionType] -
          questionTypeOrder[right.questionType] ||
        left.id.localeCompare(right.id),
    )
    .slice(0, maxItems)
    .map(toPresentationItem);
};

export const toKnowledgeQuizPresentationItem = (input: {
  bank: KnowledgeEligibleQuizBank;
  quizItemId: string;
}): KnowledgeQuizPresentationItem | null => {
  const items = getEligibleKnowledgeQuizBankItems(input.bank);
  if (!items) {
    return null;
  }

  const item = items.find((candidate) => candidate.id === input.quizItemId);
  return item ? toPresentationItem(item) : null;
};

export const evaluateKnowledgeQuizSelection = (input: {
  bank: KnowledgeEligibleQuizBank;
  quizItemId: string;
  selectedOptionId: string;
}): KnowledgeQuizEvaluation | null => {
  const items = getEligibleKnowledgeQuizBankItems(input.bank);
  if (!items) {
    return null;
  }

  const item = items.find((candidate) => candidate.id === input.quizItemId);
  const option = item?.options.find(
    (candidate) => candidate.id === input.selectedOptionId,
  );
  if (!item || !option) {
    return null;
  }

  return {
    schemaVersion: KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION,
    quizItemId: item.id,
    articleVersionId: item.articleVersionId,
    selectedOptionId: input.selectedOptionId,
    correct: input.selectedOptionId === item.correctOptionId,
    feedback: option.feedback,
  };
};
