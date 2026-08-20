import { describe, expect, it } from 'vitest';

import {
  KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION,
  KNOWLEDGE_SCHEMA_VERSION,
  assembleKnowledgeQuiz,
  evaluateKnowledgeQuizBank,
  evaluateKnowledgeQuizSelection,
  prepareKnowledgeQuizBank,
  toKnowledgeQuizPresentationItem,
  type KnowledgeArticle,
  type KnowledgeArticleVersion,
  type KnowledgeClaim,
  type KnowledgeEligibleQuizBank,
  type KnowledgePublicationCandidate,
  type KnowledgeQuizItem,
  type KnowledgeSource,
} from './index.js';

const articleId = '11111111-1111-4111-8111-111111111111';
const articleVersionId = '22222222-2222-4222-8222-222222222222';
const otherArticleVersionId = '33333333-3333-4333-8333-333333333333';
const claimId = '44444444-4444-4444-8444-444444444444';
const quizId = '55555555-5555-4555-8555-555555555555';
const sourceId = '66666666-6666-4666-8666-666666666666';

const article = (
  overrides: Partial<KnowledgeArticle> = {},
): KnowledgeArticle => ({
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: articleId,
  slug: 'protein-basics',
  primaryConceptId: 'protein_basics',
  category: 'nutrition',
  format: 'quick_lesson',
  riskTier: 'tier_1',
  createdAt: '2026-08-19T00:00:00.000Z',
  ...overrides,
});

const version = (
  overrides: Partial<KnowledgeArticleVersion> = {},
): KnowledgeArticleVersion => ({
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: articleVersionId,
  articleId,
  locale: 'en',
  conceptIds: ['protein_basics'],
  version: 1,
  title: 'Protein basics',
  summary: 'A reviewed introduction to dietary protein.',
  bodyMarkdown: 'Dietary protein supplies amino acids.',
  reviewState: 'approved',
  humanReviewed: true,
  createdAt: '2026-08-19T00:00:00.000Z',
  publishedAt: '2026-08-19T00:00:00.000Z',
  ...overrides,
});

const source = (overrides: Partial<KnowledgeSource> = {}): KnowledgeSource => ({
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: sourceId,
  sourceType: 'position_statement',
  title: 'Reviewed protein source',
  publisher: 'Example publisher',
  publishedAt: '2026-01-01T00:00:00.000Z',
  url: 'https://example.com/protein',
  doi: null,
  allowlisted: true,
  ...overrides,
});

const claim = (overrides: Partial<KnowledgeClaim> = {}): KnowledgeClaim => ({
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: claimId,
  articleVersionId,
  text: 'Dietary protein supplies amino acids.',
  evidenceStrength: 'strong',
  reviewState: 'approved',
  sourceIds: [sourceId],
  humanReviewed: true,
  ...overrides,
});

const quiz = (
  overrides: Partial<KnowledgeQuizItem> = {},
): KnowledgeQuizItem => ({
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: quizId,
  articleVersionId,
  conceptIds: ['protein_basics'],
  claimIds: [claimId],
  questionType: 'recall',
  question: 'What does dietary protein supply?',
  options: [
    { id: 'a', label: 'Amino acids', feedback: 'Correct.' },
    { id: 'b', label: 'Only water', feedback: 'Protein is not only water.' },
    {
      id: 'c',
      label: 'Only minerals',
      feedback: 'Protein is not only minerals.',
    },
    {
      id: 'd',
      label: 'Only glucose',
      feedback: 'Protein is not only glucose.',
    },
  ],
  correctOptionId: 'a',
  reviewState: 'approved',
  humanReviewed: true,
  ...overrides,
});

const candidate = (
  overrides: Partial<KnowledgePublicationCandidate> = {},
): KnowledgePublicationCandidate => ({
  article: article(),
  version: version(),
  claims: [claim()],
  sources: [source()],
  quizItems: [quiz()],
  ...overrides,
});

describe('evaluateKnowledgeQuizBank', () => {
  it('accepts approved exact-version quiz items grounded in approved claims', () => {
    expect(
      evaluateKnowledgeQuizBank({
        articleVersionId,
        riskTier: 'tier_1',
        claims: [claim()],
        quizItems: [quiz()],
      }),
    ).toEqual({
      schemaVersion: KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION,
      status: 'eligible',
      issues: [],
    });
  });

  it('fails closed for cross-version, unapproved and missing-claim material', () => {
    const result = evaluateKnowledgeQuizBank({
      articleVersionId,
      riskTier: 'tier_1',
      claims: [claim({ reviewState: 'draft' })],
      quizItems: [
        quiz({
          articleVersionId: otherArticleVersionId,
          reviewState: 'review_ready',
          claimIds: [claimId, '77777777-7777-4777-8777-777777777777'],
        }),
      ],
    });

    expect(result.status).toBe('blocked');
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'wrong_article_version',
        'quiz_not_approved',
        'claim_not_approved',
        'claim_missing',
      ]),
    );
  });

  it('requires human-reviewed quiz evidence for tier 3', () => {
    const result = evaluateKnowledgeQuizBank({
      articleVersionId,
      riskTier: 'tier_3',
      claims: [claim({ humanReviewed: false })],
      quizItems: [quiz({ humanReviewed: false })],
    });

    expect(result.status).toBe('blocked');
    expect(
      result.issues.filter(
        (issue) => issue.code === 'tier_3_human_review_required',
      ),
    ).toHaveLength(2);
  });

  it('rejects duplicate item identity and duplicate normalized questions', () => {
    const result = evaluateKnowledgeQuizBank({
      articleVersionId,
      riskTier: 'tier_1',
      claims: [claim()],
      quizItems: [
        quiz(),
        quiz({ question: '  WHAT does dietary   protein supply? ' }),
      ],
    });

    expect(result.status).toBe('blocked');
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['duplicate_quiz_item', 'duplicate_question']),
    );
  });

  it('rejects duplicate claim identity before item lookup can become ambiguous', () => {
    const result = evaluateKnowledgeQuizBank({
      articleVersionId,
      riskTier: 'tier_1',
      claims: [claim(), claim()],
      quizItems: [quiz()],
    });

    expect(result.status).toBe('blocked');
    expect(result.issues).toContainEqual({
      code: 'duplicate_claim',
      quizItemId: null,
      claimId,
    });
  });
});

describe('eligible quiz-bank boundary', () => {
  it('prepares an opaque bank only when both publication and quiz gates pass', () => {
    const prepared = prepareKnowledgeQuizBank(candidate());

    expect(prepared.publicationDecision).toEqual({
      publishable: true,
      issues: [],
    });
    expect(prepared.quizDecision.status).toBe('eligible');
    expect(prepared.bank).not.toBeNull();
    expect(prepared.bank).not.toHaveProperty('items');
    expect(JSON.stringify(prepared.bank)).not.toContain('correctOptionId');
    expect(JSON.stringify(prepared.bank)).not.toContain('feedback');
  });

  it('does not prepare a bank when full publication eligibility fails', () => {
    const prepared = prepareKnowledgeQuizBank(
      candidate({ sources: [source({ allowlisted: false })] }),
    );

    expect(prepared.publicationDecision.publishable).toBe(false);
    expect(prepared.quizDecision.status).toBe('eligible');
    expect(prepared.bank).toBeNull();
  });

  it('does not prepare tier-3 content without exact human-review evidence', () => {
    const prepared = prepareKnowledgeQuizBank(
      candidate({
        article: article({ riskTier: 'tier_3' }),
        version: version({ humanReviewed: false }),
        claims: [claim({ humanReviewed: false })],
        quizItems: [quiz({ humanReviewed: false })],
      }),
    );

    expect(prepared.publicationDecision.publishable).toBe(false);
    expect(prepared.quizDecision.status).toBe('blocked');
    expect(prepared.bank).toBeNull();
  });

  it('rejects structurally forged banks at presentation and evaluation helpers', () => {
    const forged = {
      articleVersionId,
      riskTier: 'tier_1',
      items: [quiz()],
    } as unknown as KnowledgeEligibleQuizBank;

    expect(assembleKnowledgeQuiz({ bank: forged })).toEqual([]);
    expect(
      toKnowledgeQuizPresentationItem({ bank: forged, quizItemId: quizId }),
    ).toBeNull();
    expect(
      evaluateKnowledgeQuizSelection({
        bank: forged,
        quizItemId: quizId,
        selectedOptionId: 'a',
      }),
    ).toBeNull();
  });

  it('rejects a forged bank even when its private brand symbol is reflected', () => {
    const prepared = prepareKnowledgeQuizBank(candidate());
    expect(prepared.bank).not.toBeNull();

    const brand = Object.getOwnPropertySymbols(prepared.bank!)[0]!;
    const forged = Object.freeze({
      [brand]: true,
      articleVersionId,
      riskTier: 'tier_1',
      items: Object.freeze([quiz({ correctOptionId: 'b' })]),
    }) as unknown as KnowledgeEligibleQuizBank;

    expect(assembleKnowledgeQuiz({ bank: forged })).toEqual([]);
    expect(
      toKnowledgeQuizPresentationItem({ bank: forged, quizItemId: quizId }),
    ).toBeNull();
    expect(
      evaluateKnowledgeQuizSelection({
        bank: forged,
        quizItemId: quizId,
        selectedOptionId: 'b',
      }),
    ).toBeNull();
  });

  it('snapshots eligible items so later source mutation cannot change the answer key', () => {
    const original = quiz();
    const prepared = prepareKnowledgeQuizBank(
      candidate({ quizItems: [original] }),
    );
    expect(prepared.bank).not.toBeNull();

    original.correctOptionId = 'b';
    original.options[0]!.feedback = 'Mutated feedback.';

    expect(
      evaluateKnowledgeQuizSelection({
        bank: prepared.bank!,
        quizItemId: quizId,
        selectedOptionId: 'a',
      }),
    ).toEqual({
      schemaVersion: KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION,
      quizItemId: quizId,
      articleVersionId,
      selectedOptionId: 'a',
      correct: true,
      feedback: 'Correct.',
    });
  });
});

describe('quiz assembly and server-side evaluation', () => {
  it('assembles an eligible bank in deterministic type/id order', () => {
    const prepared = prepareKnowledgeQuizBank(
      candidate({
        quizItems: [
          quiz({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            question: 'Application question?',
            questionType: 'application',
          }),
          quiz({
            id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            question: 'Understanding question?',
            questionType: 'understanding',
          }),
          quiz({
            id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            question: 'Recall question?',
            questionType: 'recall',
          }),
        ],
      }),
    );

    expect(prepared.bank).not.toBeNull();
    expect(
      assembleKnowledgeQuiz({ bank: prepared.bank!, maxItems: 3 }).map(
        (item) => item.questionType,
      ),
    ).toEqual(['recall', 'understanding', 'application']);
  });

  it('never exposes the answer key or feedback through assembly or presentation', () => {
    const prepared = prepareKnowledgeQuizBank(candidate());
    expect(prepared.bank).not.toBeNull();

    const assembled = assembleKnowledgeQuiz({ bank: prepared.bank! });
    expect(assembled).toHaveLength(1);
    expect(assembled[0]).not.toHaveProperty('correctOptionId');
    expect(assembled[0]).not.toHaveProperty('reviewState');
    expect(assembled[0]!.options[0]).toEqual({ id: 'a', label: 'Amino acids' });
    expect(assembled[0]!.options[0]).not.toHaveProperty('feedback');

    const presented = toKnowledgeQuizPresentationItem({
      bank: prepared.bank!,
      quizItemId: quizId,
    });

    expect(presented).not.toBeNull();
    expect(presented).not.toHaveProperty('correctOptionId');
    expect(presented).not.toHaveProperty('reviewState');
    expect(presented!.options[0]).toEqual({ id: 'a', label: 'Amino acids' });
    expect(presented!.options[0]).not.toHaveProperty('feedback');
  });

  it('evaluates only items inside the eligible exact-version bank', () => {
    const prepared = prepareKnowledgeQuizBank(candidate());
    expect(prepared.bank).not.toBeNull();

    expect(
      evaluateKnowledgeQuizSelection({
        bank: prepared.bank!,
        quizItemId: quizId,
        selectedOptionId: 'b',
      }),
    ).toEqual({
      schemaVersion: KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION,
      quizItemId: quizId,
      articleVersionId,
      selectedOptionId: 'b',
      correct: false,
      feedback: 'Protein is not only water.',
    });

    expect(
      evaluateKnowledgeQuizSelection({
        bank: prepared.bank!,
        quizItemId: '88888888-8888-4888-8888-888888888888',
        selectedOptionId: 'a',
      }),
    ).toBeNull();
    expect(
      evaluateKnowledgeQuizSelection({
        bank: prepared.bank!,
        quizItemId: quizId,
        selectedOptionId: 'z',
      }),
    ).toBeNull();
  });
});
