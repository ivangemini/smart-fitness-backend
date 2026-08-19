import { describe, expect, it } from 'vitest';

import {
  KNOWLEDGE_SCHEMA_VERSION,
  publishedKnowledgeArticleSchema,
} from './index.js';

const article = () => ({
  schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
  articleId: '11111111-1111-4111-8111-111111111111',
  articleVersionId: '22222222-2222-4222-8222-222222222222',
  slug: 'protein-basics',
  locale: 'en',
  version: 1,
  primaryConceptId: 'protein_basics',
  conceptIds: ['protein_basics'],
  category: 'nutrition',
  format: 'quick_lesson',
  riskTier: 'tier_1',
  title: 'Protein basics',
  summary: 'A concise introduction to dietary protein.',
  publishedAt: '2026-08-19T12:00:00.000Z',
  bodyMarkdown: '## Protein\n\nDietary protein supplies amino acids.',
  claims: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      text: 'Dietary protein supplies amino acids.',
      evidenceStrength: 'strong',
      sources: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          sourceType: 'systematic_review',
          title: 'Protein review',
          publisher: 'Example Journal',
          publishedAt: '2025-01-01T00:00:00.000Z',
          url: 'https://example.com/protein-review',
          doi: null,
        },
      ],
    },
  ],
  quizItems: [
    {
      id: '55555555-5555-4555-8555-555555555555',
      conceptIds: ['protein_basics'],
      questionType: 'recall',
      question: 'What does dietary protein supply?',
      options: [
        { id: 'a', label: 'Amino acids' },
        { id: 'b', label: 'Only water' },
        { id: 'c', label: 'Only minerals' },
        { id: 'd', label: 'Only glucose' },
      ],
    },
  ],
});

describe('published Knowledge reader contracts', () => {
  it('accepts the minimized article projection', () => {
    expect(publishedKnowledgeArticleSchema.parse(article()).slug).toBe(
      'protein-basics',
    );
  });

  it('rejects answer keys, feedback, editorial and source-allowlist state', () => {
    const answerKeyLeak = article();
    expect(() =>
      publishedKnowledgeArticleSchema.parse({
        ...answerKeyLeak,
        quizItems: [
          {
            ...answerKeyLeak.quizItems[0],
            correctOptionId: 'a',
          },
        ],
      }),
    ).toThrow();

    const feedbackLeak = article();
    expect(() =>
      publishedKnowledgeArticleSchema.parse({
        ...feedbackLeak,
        quizItems: [
          {
            ...feedbackLeak.quizItems[0],
            options: [
              { id: 'a', label: 'Amino acids', feedback: 'Correct.' },
              ...feedbackLeak.quizItems[0]!.options.slice(1),
            ],
          },
        ],
      }),
    ).toThrow();

    expect(() =>
      publishedKnowledgeArticleSchema.parse({
        ...article(),
        reviewState: 'approved',
      }),
    ).toThrow();

    const sourceLeak = article();
    expect(() =>
      publishedKnowledgeArticleSchema.parse({
        ...sourceLeak,
        claims: [
          {
            ...sourceLeak.claims[0],
            sources: [
              {
                ...sourceLeak.claims[0]!.sources[0],
                allowlisted: true,
              },
            ],
          },
        ],
      }),
    ).toThrow();
  });
});
