import { describe, expect, it } from 'vitest';

import type {
  KnowledgeArticle,
  KnowledgeArticleVersion,
  KnowledgeClaim,
  KnowledgeQuizItem,
  KnowledgeSource,
} from './contracts.js';
import { KNOWLEDGE_SCHEMA_VERSION } from './contracts.js';
import { evaluateKnowledgePublication } from './publication.js';

const source: KnowledgeSource = {
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: '10000000-0000-4000-8000-000000000001',
  sourceType: 'systematic_review',
  title: 'Reviewed source',
  publisher: 'Reviewed publisher',
  publishedAt: '2026-01-01T00:00:00.000Z',
  url: 'https://example.com/reviewed-source',
  doi: null,
  allowlisted: true,
};

const article: KnowledgeArticle = {
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: '20000000-0000-4000-8000-000000000001',
  slug: 'rir-basics',
  primaryConceptId: 'rir',
  category: 'training',
  format: 'quick_lesson',
  riskTier: 'tier_1',
  createdAt: '2026-08-19T00:00:00.000Z',
};

const version: KnowledgeArticleVersion = {
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: '20000000-0000-4000-8000-000000000002',
  articleId: article.id,
  locale: 'en',
  conceptIds: ['rir'],
  version: 1,
  title: 'RIR basics',
  summary: 'A bounded introduction to repetitions in reserve.',
  bodyMarkdown: 'Reviewed article body.',
  reviewState: 'approved',
  humanReviewed: false,
  createdAt: '2026-08-19T00:00:00.000Z',
  publishedAt: null,
};

const claim: KnowledgeClaim = {
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: '30000000-0000-4000-8000-000000000001',
  articleVersionId: version.id,
  text: 'RIR is an estimate of repetitions remaining before the chosen endpoint.',
  evidenceStrength: 'moderate',
  reviewState: 'approved',
  sourceIds: [source.id],
  humanReviewed: false,
};

const quizItem: KnowledgeQuizItem = {
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: '40000000-0000-4000-8000-000000000001',
  articleVersionId: version.id,
  conceptIds: ['rir'],
  claimIds: [claim.id],
  questionType: 'understanding',
  question: 'What does an RIR estimate describe?',
  options: [
    {
      id: 'a',
      label: 'Repetitions remaining',
      feedback: 'This is the reviewed concept.',
    },
    {
      id: 'b',
      label: 'Workout duration',
      feedback: 'Duration is a different variable.',
    },
    {
      id: 'c',
      label: 'Exercise order',
      feedback: 'Exercise order is a different variable.',
    },
    {
      id: 'd',
      label: 'Rest timer length',
      feedback: 'Rest length is a different variable.',
    },
  ],
  correctOptionId: 'a',
  reviewState: 'approved',
  humanReviewed: false,
};

describe('evaluateKnowledgePublication', () => {
  it('allows a fully approved evidence-linked localized article package', () => {
    expect(
      evaluateKnowledgePublication({
        article,
        version,
        claims: [claim],
        quizItems: [quizItem],
        sources: [source],
      }),
    ).toEqual({ publishable: true, issues: [] });
  });

  it('fails closed for version identity or primary-concept drift', () => {
    const decision = evaluateKnowledgePublication({
      article,
      version: {
        ...version,
        articleId: '20000000-0000-4000-8000-000000000099',
        conceptIds: ['training_volume'],
      },
      claims: [claim],
      quizItems: [quizItem],
      sources: [source],
    });

    expect(decision.publishable).toBe(false);
    expect(decision.issues).toEqual(
      expect.arrayContaining([
        { code: 'article_version_mismatch', referenceId: version.id },
        { code: 'article_primary_concept_missing', referenceId: version.id },
      ]),
    );
  });

  it('fails closed for unapproved claims or non-allowlisted evidence', () => {
    const decision = evaluateKnowledgePublication({
      article,
      version,
      claims: [{ ...claim, reviewState: 'review_ready' }],
      quizItems: [quizItem],
      sources: [{ ...source, allowlisted: false }],
    });

    expect(decision.publishable).toBe(false);
    expect(decision.issues).toEqual(
      expect.arrayContaining([
        { code: 'claim_not_approved', referenceId: claim.id },
        { code: 'source_not_allowlisted', referenceId: source.id },
        { code: 'quiz_claim_not_approved', referenceId: quizItem.id },
      ]),
    );
  });

  it('requires human review for tier-3 version, claims and quizzes', () => {
    const decision = evaluateKnowledgePublication({
      article: { ...article, riskTier: 'tier_3' },
      version: { ...version, humanReviewed: false },
      claims: [{ ...claim, humanReviewed: false }],
      quizItems: [{ ...quizItem, humanReviewed: false }],
      sources: [source],
    });

    expect(decision.publishable).toBe(false);
    expect(decision.issues).toEqual(
      expect.arrayContaining([
        {
          code: 'tier_3_version_requires_human_review',
          referenceId: version.id,
        },
        {
          code: 'tier_3_claim_requires_human_review',
          referenceId: claim.id,
        },
        {
          code: 'tier_3_quiz_requires_human_review',
          referenceId: quizItem.id,
        },
      ]),
    );
  });
});
