import { describe, expect, it, vi } from 'vitest';

import {
  KNOWLEDGE_SCHEMA_VERSION,
  type KnowledgePublicationCandidate,
} from '../../modules/knowledge/index.js';
import { KnowledgeReaderService } from './knowledge-reader-service.js';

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

const withDisallowedSource = (
  fixture: KnowledgePublicationCandidate,
): KnowledgePublicationCandidate => ({
  ...fixture,
  sources: fixture.sources.map((source, index) =>
    index === 0 ? { ...source, allowlisted: false } : source,
  ),
});

const trainingCandidate = (): KnowledgePublicationCandidate => {
  const fixture = candidate();
  fixture.article = {
    ...fixture.article,
    slug: 'rir-basics',
    primaryConceptId: 'rir',
    category: 'training',
  };
  fixture.version = {
    ...fixture.version,
    conceptIds: ['rir'],
    title: 'RIR basics',
    summary: 'Understand repetitions in reserve and how to apply them.',
  };
  fixture.quizItems = fixture.quizItems.map((item) => ({
    ...item,
    conceptIds: ['rir'],
  }));
  return fixture;
};

describe('KnowledgeReaderService', () => {
  it('returns only the published projection for an eligible article', async () => {
    const fixture = candidate();
    const service = new KnowledgeReaderService({
      listPublishedCandidates: vi.fn().mockResolvedValue([fixture]),
      getPublishedCandidateBySlug: vi.fn().mockResolvedValue(fixture),
    });

    const list = await service.list({ locale: 'en' });
    const detail = await service.getBySlug({
      slug: 'protein-basics',
      locale: 'en',
    });

    expect(list.articles).toHaveLength(1);
    expect(detail?.slug).toBe('protein-basics');
    expect(detail?.claims[0]?.sources[0]?.title).toBe('Protein review');
    expect(detail).not.toHaveProperty('reviewState');
    expect(detail).not.toHaveProperty('humanReviewed');
    expect(detail?.claims[0]?.sources[0]).not.toHaveProperty('allowlisted');
    expect(detail?.quizItems[0]).not.toHaveProperty('correctOptionId');
    expect(detail?.quizItems[0]).not.toHaveProperty('claimIds');
    expect(detail?.quizItems[0]?.options[0]).not.toHaveProperty('feedback');
  });

  it('filters after publication validation and only then applies the requested limit', async () => {
    const invalid = withDisallowedSource(candidate());
    const matching = trainingCandidate();
    const listPublishedCandidates = vi
      .fn()
      .mockResolvedValue([invalid, matching]);
    const service = new KnowledgeReaderService({
      listPublishedCandidates,
      getPublishedCandidateBySlug: vi.fn().mockResolvedValue(null),
    });

    await expect(
      service.list({
        locale: 'en',
        category: 'training',
        conceptId: 'rir',
        query: 'RESERVE',
        limit: 1,
      }),
    ).resolves.toEqual({
      articles: [
        expect.objectContaining({
          slug: 'rir-basics',
          category: 'training',
          conceptIds: ['rir'],
        }),
      ],
    });
    expect(listPublishedCandidates).toHaveBeenCalledWith({
      locale: 'en',
      limit: 500,
    });
  });

  it('fails closed when evidence is not publication-eligible', async () => {
    const fixture = withDisallowedSource(candidate());
    const service = new KnowledgeReaderService({
      listPublishedCandidates: vi.fn().mockResolvedValue([fixture]),
      getPublishedCandidateBySlug: vi.fn().mockResolvedValue(fixture),
    });

    await expect(service.list({ locale: 'en' })).resolves.toEqual({
      articles: [],
    });
    await expect(
      service.getBySlug({ slug: 'protein-basics', locale: 'en' }),
    ).resolves.toBeNull();
  });
});
