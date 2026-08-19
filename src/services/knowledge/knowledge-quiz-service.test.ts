import { describe, expect, it, vi } from 'vitest';

import {
  KNOWLEDGE_SCHEMA_VERSION,
  type KnowledgePublicationCandidate,
} from '../../modules/knowledge/index.js';
import { KnowledgeQuizService } from './knowledge-quiz-service.js';

const candidate = (): KnowledgePublicationCandidate => ({
  article: {
    schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'protein-basics',
    primaryConceptId: 'protein_basics',
    category: 'nutrition',
    format: 'quick_lesson',
    riskTier: 'tier_1',
    createdAt: '2026-08-19T10:00:00.000Z',
  },
  version: {
    schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    id: '22222222-2222-4222-8222-222222222222',
    articleId: '11111111-1111-4111-8111-111111111111',
    locale: 'en',
    conceptIds: ['protein_basics'],
    version: 1,
    title: 'Protein basics',
    summary: 'A concise introduction to dietary protein.',
    bodyMarkdown: '## Protein\n\nProtein supplies amino acids.',
    reviewState: 'approved',
    humanReviewed: false,
    createdAt: '2026-08-19T10:00:00.000Z',
    publishedAt: '2026-08-19T11:00:00.000Z',
  },
  claims: [
    {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: '33333333-3333-4333-8333-333333333333',
      articleVersionId: '22222222-2222-4222-8222-222222222222',
      text: 'Protein supplies amino acids.',
      evidenceStrength: 'strong',
      reviewState: 'approved',
      sourceIds: ['44444444-4444-4444-8444-444444444444'],
      humanReviewed: false,
    },
  ],
  sources: [
    {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: '44444444-4444-4444-8444-444444444444',
      sourceType: 'systematic_review',
      title: 'Protein review',
      publisher: 'Example Journal',
      publishedAt: '2025-01-01T00:00:00.000Z',
      url: 'https://example.com/protein-review',
      doi: null,
      allowlisted: true,
    },
  ],
  quizItems: [
    {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: '55555555-5555-4555-8555-555555555555',
      articleVersionId: '22222222-2222-4222-8222-222222222222',
      conceptIds: ['protein_basics'],
      claimIds: ['33333333-3333-4333-8333-333333333333'],
      questionType: 'recall',
      question: 'What does dietary protein supply?',
      options: [
        { id: 'a', label: 'Amino acids', feedback: 'Correct.' },
        { id: 'b', label: 'Only glucose', feedback: 'Not correct.' },
        { id: 'c', label: 'Only minerals', feedback: 'Not correct.' },
        { id: 'd', label: 'Only water', feedback: 'Not correct.' },
      ],
      correctOptionId: 'a',
      reviewState: 'approved',
      humanReviewed: false,
    },
  ],
});

const evaluate = async (
  repositoryResult: KnowledgePublicationCandidate | null,
  selectedOptionId = 'b',
) => {
  const getPublishedCandidateByVersion = vi
    .fn()
    .mockResolvedValue(repositoryResult);
  const service = new KnowledgeQuizService({ getPublishedCandidateByVersion });
  const result = await service.evaluateAnswer({
    slug: 'protein-basics',
    locale: 'en',
    articleVersionId: '22222222-2222-4222-8222-222222222222',
    quizItemId: '55555555-5555-4555-8555-555555555555',
    selectedOptionId,
  });
  return { getPublishedCandidateByVersion, result };
};

describe('KnowledgeQuizService', () => {
  it('evaluates an explicit answer against the exact published article version', async () => {
    const { getPublishedCandidateByVersion, result } = await evaluate(candidate());

    expect(getPublishedCandidateByVersion).toHaveBeenCalledWith({
      slug: 'protein-basics',
      locale: 'en',
      articleVersionId: '22222222-2222-4222-8222-222222222222',
    });
    expect(result).toMatchObject({
      status: 'ok',
      result: {
        articleVersionId: '22222222-2222-4222-8222-222222222222',
        quizItemId: '55555555-5555-4555-8555-555555555555',
        selectedOptionId: 'b',
        correctOptionId: 'a',
        correct: false,
      },
    });
    if (result.status === 'ok') {
      expect(result.result.options).toEqual([
        { id: 'a', label: 'Amino acids', feedback: 'Correct.', correct: true },
        { id: 'b', label: 'Only glucose', feedback: 'Not correct.', correct: false },
        { id: 'c', label: 'Only minerals', feedback: 'Not correct.', correct: false },
        { id: 'd', label: 'Only water', feedback: 'Not correct.', correct: false },
      ]);
    }
  });

  it('fails closed when the exact article version is absent or no longer publication-eligible', async () => {
    await expect(evaluate(null)).resolves.toMatchObject({
      result: { status: 'not_found' },
    });

    const invalid = candidate();
    invalid.sources[0] = { ...invalid.sources[0]!, allowlisted: false };
    await expect(evaluate(invalid)).resolves.toMatchObject({
      result: { status: 'not_found' },
    });
  });

  it('rejects an unknown selected option without returning the answer key', async () => {
    const { result } = await evaluate(candidate(), 'missing');
    expect(result).toEqual({ status: 'invalid_option' });
  });
});
