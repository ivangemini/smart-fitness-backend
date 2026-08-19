import { describe, expect, it } from 'vitest';

import {
  KNOWLEDGE_QUIZ_BANK_SCHEMA_VERSION,
  KNOWLEDGE_SCHEMA_VERSION,
  assembleKnowledgeQuiz,
  evaluateKnowledgeQuizBank,
  evaluateKnowledgeQuizSelection,
  toKnowledgeQuizPresentationItem,
  type KnowledgeClaim,
  type KnowledgeQuizItem,
} from './index.js';

const articleVersionId = '11111111-1111-4111-8111-111111111111';
const otherArticleVersionId = '22222222-2222-4222-8222-222222222222';
const claimId = '33333333-3333-4333-8333-333333333333';
const quizId = '44444444-4444-4444-8444-444444444444';

const claim = (overrides: Partial<KnowledgeClaim> = {}): KnowledgeClaim => ({
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  id: claimId,
  articleVersionId,
  text: 'Dietary protein supplies amino acids.',
  evidenceStrength: 'strong',
  reviewState: 'approved',
  sourceIds: ['55555555-5555-4555-8555-555555555555'],
  humanReviewed: true,
  ...overrides,
});

const quiz = (overrides: Partial<KnowledgeQuizItem> = {}): KnowledgeQuizItem => ({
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
    { id: 'c', label: 'Only minerals', feedback: 'Protein is not only minerals.' },
    { id: 'd', label: 'Only glucose', feedback: 'Protein is not only glucose.' },
  ],
  correctOptionId: 'a',
  reviewState: 'approved',
  humanReviewed: true,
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
          claimIds: [claimId, '66666666-6666-4666-8666-666666666666'],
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

  it('rejects duplicate normalized question text', () => {
    const result = evaluateKnowledgeQuizBank({
      articleVersionId,
      riskTier: 'tier_1',
      claims: [claim()],
      quizItems: [
        quiz(),
        quiz({
          id: '77777777-7777-4777-8777-777777777777',
          question: '  WHAT does dietary   protein supply? ',
        }),
      ],
    });

    expect(result.status).toBe('blocked');
    expect(result.issues).toContainEqual({
      code: 'duplicate_question',
      quizItemId: '77777777-7777-4777-8777-777777777777',
      claimId: null,
    });
  });
});

describe('quiz assembly and evaluation', () => {
  it('assembles only approved exact-version items in deterministic type/id order', () => {
    const items = assembleKnowledgeQuiz({
      articleVersionId,
      maxItems: 3,
      quizItems: [
        quiz({
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          questionType: 'application',
        }),
        quiz({
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          questionType: 'understanding',
        }),
        quiz({
          id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          questionType: 'recall',
        }),
        quiz({
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          reviewState: 'draft',
        }),
        quiz({
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          articleVersionId: otherArticleVersionId,
        }),
      ],
    });

    expect(items.map((item) => item.questionType)).toEqual([
      'recall',
      'understanding',
      'application',
    ]);
  });

  it('never exposes the answer key in presentation DTOs', () => {
    const presented = toKnowledgeQuizPresentationItem(quiz());

    expect(presented).not.toHaveProperty('correctOptionId');
    expect(presented).not.toHaveProperty('reviewState');
    expect(presented.options[0]).toEqual({ id: 'a', label: 'Amino acids' });
    expect(presented.options[0]).not.toHaveProperty('feedback');
  });

  it('evaluates approved selections server-side and returns only selected feedback', () => {
    expect(
      evaluateKnowledgeQuizSelection({ item: quiz(), selectedOptionId: 'b' }),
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
        item: quiz({ reviewState: 'draft' }),
        selectedOptionId: 'a',
      }),
    ).toBeNull();
    expect(
      evaluateKnowledgeQuizSelection({ item: quiz(), selectedOptionId: 'z' }),
    ).toBeNull();
  });
});
