import { describe, expect, it, vi } from 'vitest';

import {
  KNOWLEDGE_SCHEMA_VERSION,
  type KnowledgePublicationCandidate,
} from '../../modules/knowledge/index.js';
import { KnowledgeLearningStateService } from './knowledge-learning-state-service.js';

const ARTICLE_ID = '11111111-1111-4111-8111-111111111111';
const OLD_VERSION_ID = '22222222-2222-4222-8222-222222222222';
const NEW_VERSION_ID = '33333333-3333-4333-8333-333333333333';
const CLAIM_ID = '44444444-4444-4444-8444-444444444444';
const SOURCE_ID = '55555555-5555-4555-8555-555555555555';
const QUIZ_ITEM_ID = '66666666-6666-4666-8666-666666666666';
const READ_AT = new Date('2026-08-19T10:00:00.000Z');
const UNDERSTOOD_AT = new Date('2026-08-19T10:05:00.000Z');

const latestCandidate = (): KnowledgePublicationCandidate => ({
  article: {
    schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    id: ARTICLE_ID,
    slug: 'protein-basics',
    primaryConceptId: 'protein_basics',
    category: 'nutrition',
    format: 'quick_lesson',
    riskTier: 'tier_1',
    createdAt: '2026-08-18T10:00:00.000Z',
  },
  version: {
    schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    id: NEW_VERSION_ID,
    articleId: ARTICLE_ID,
    locale: 'en',
    conceptIds: ['protein_basics'],
    version: 2,
    title: 'Protein basics v2',
    summary: 'Updated reviewed protein guidance.',
    bodyMarkdown: '## Protein\n\nProtein supplies amino acids.',
    reviewState: 'approved',
    humanReviewed: false,
    createdAt: '2026-08-20T10:00:00.000Z',
    publishedAt: '2026-08-20T11:00:00.000Z',
  },
  claims: [
    {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: CLAIM_ID,
      articleVersionId: NEW_VERSION_ID,
      text: 'Protein supplies amino acids.',
      evidenceStrength: 'strong',
      reviewState: 'approved',
      sourceIds: [SOURCE_ID],
      humanReviewed: false,
    },
  ],
  sources: [
    {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: SOURCE_ID,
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
      id: QUIZ_ITEM_ID,
      articleVersionId: NEW_VERSION_ID,
      conceptIds: ['protein_basics'],
      claimIds: [CLAIM_ID],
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

describe('KnowledgeLearningStateService', () => {
  it('derives refresh_useful from exact article identities rather than a global published scan', async () => {
    const candidate = latestCandidate();
    const listPublishedCandidatesByArticleIds = vi
      .fn()
      .mockResolvedValue([candidate]);
    const getPublishedCandidateBySlug = vi.fn();
    const reader = {
      listPublishedCandidatesByArticleIds,
      getPublishedCandidateBySlug,
    };
    const states = {
      listForUser: vi.fn().mockResolvedValue([
        {
          article: {
            id: ARTICLE_ID,
            slug: 'protein-basics',
          },
          version: {
            id: OLD_VERSION_ID,
            articleId: ARTICLE_ID,
            locale: 'en',
            version: 1,
          },
          state: {
            articleId: ARTICLE_ID,
            articleVersionId: OLD_VERSION_ID,
            readAt: READ_AT,
            understoodAt: UNDERSTOOD_AT,
            understoodQuizItemIds: [QUIZ_ITEM_ID],
            revision: 2,
          },
        },
      ]),
      getArticleVersionMetadata: vi.fn(),
      getForUserVersion: vi.fn(),
      markRead: vi.fn(),
      markUnderstood: vi.fn(),
    };
    const service = new KnowledgeLearningStateService(
      reader as never,
      states as never,
    );

    await expect(
      service.list({ userId: 'owner-123', limit: 500 }),
    ).resolves.toEqual({
      schemaVersion: 'knowledge-learning-state-v1',
      states: [
        expect.objectContaining({
          articleId: ARTICLE_ID,
          articleVersionId: OLD_VERSION_ID,
          version: 1,
          state: 'refresh_useful',
          evidenceState: 'understood',
          contentAvailable: false,
          latestArticleVersionId: NEW_VERSION_ID,
          latestVersion: 2,
          refreshReason: 'newer_published_version',
        }),
      ],
    });
    expect(listPublishedCandidatesByArticleIds).toHaveBeenCalledWith({
      articleIds: [ARTICLE_ID],
      locale: 'en',
    });
    expect(getPublishedCandidateBySlug).not.toHaveBeenCalled();
  });
});
