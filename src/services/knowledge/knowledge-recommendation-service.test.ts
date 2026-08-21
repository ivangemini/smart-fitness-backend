import { describe, expect, it, vi } from 'vitest';

import {
  KNOWLEDGE_NORMALIZED_FINDING_SCHEMA_VERSION,
  KNOWLEDGE_RECOMMENDATION_RULE_SCHEMA_VERSION,
  KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
  KNOWLEDGE_SCHEMA_VERSION,
  type KnowledgePublicationCandidate,
} from '../../modules/knowledge/index.js';
import { KnowledgeRecommendationService } from './knowledge-recommendation-service.js';

const ARTICLE = '11111111-1111-4111-8111-111111111111';
const VERSION = '22222222-2222-4222-8222-222222222222';
const SOURCE = '33333333-3333-4333-8333-333333333333';
const CLAIM = '44444444-4444-4444-8444-444444444444';
const QUIZ = '55555555-5555-4555-8555-555555555555';
const RUN = '66666666-6666-4666-8666-666666666666';
const RULE = '77777777-7777-4777-8777-777777777777';

const candidate: KnowledgePublicationCandidate = {
  article: {
    schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    id: ARTICLE,
    slug: 'training-basics',
    primaryConceptId: 'training_basics',
    category: 'training',
    format: 'quick_lesson',
    riskTier: 'tier_1',
    createdAt: '2026-08-01T00:00:00.000Z',
  },
  version: {
    schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    id: VERSION,
    articleId: ARTICLE,
    locale: 'en',
    conceptIds: ['training_basics'],
    version: 1,
    title: 'Training basics',
    summary: 'Summary',
    bodyMarkdown: '# Body',
    reviewState: 'approved',
    humanReviewed: false,
    createdAt: '2026-08-01T00:00:00.000Z',
    publishedAt: '2026-08-10T00:00:00.000Z',
  },
  claims: [
    {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: CLAIM,
      articleVersionId: VERSION,
      text: 'Claim',
      evidenceStrength: 'strong',
      reviewState: 'approved',
      sourceIds: [SOURCE],
      humanReviewed: false,
    },
  ],
  sources: [
    {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: SOURCE,
      sourceType: 'systematic_review',
      title: 'Source',
      publisher: 'Publisher',
      publishedAt: null,
      url: 'https://example.com/source',
      doi: null,
      allowlisted: true,
    },
  ],
  quizItems: [
    {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: QUIZ,
      articleVersionId: VERSION,
      conceptIds: ['training_basics'],
      claimIds: [CLAIM],
      questionType: 'recall',
      question: 'Question?',
      options: ['a', 'b', 'c', 'd'].map((id) => ({
        id,
        label: id,
        feedback: id,
      })),
      correctOptionId: 'a',
      reviewState: 'approved',
      humanReviewed: false,
    },
  ],
};

const selectionInput = {
  schemaVersion: KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
  locale: 'en' as const,
  now: '2026-08-20T18:00:00.000Z',
  findings: [
    {
      schemaVersion: KNOWLEDGE_NORMALIZED_FINDING_SCHEMA_VERSION,
      findingId: 'finding-1',
      findingCode: 'training_signal',
      findingPolicyVersion: 1,
      priority: 50,
      sourceRunId: RUN,
    },
  ],
  rules: [
    {
      schemaVersion: KNOWLEDGE_RECOMMENDATION_RULE_SCHEMA_VERSION,
      ruleId: RULE,
      ruleVersion: 1,
      status: 'active' as const,
      findingCode: 'training_signal',
      minFindingPolicyVersion: 1,
      maxFindingPolicyVersion: 1,
      articleId: ARTICLE,
      pinnedArticleVersionId: null,
      minArticleVersion: null,
      maxArticleVersion: null,
      locales: ['en' as const],
      allowedRiskTiers: ['tier_1' as const],
      priority: 50,
      cooldownSeconds: 3_600,
      deliveryWindowSeconds: 86_400,
      maxDeliveriesPerWindow: 3,
    },
  ],
  learningStates: [],
  deliveryHistory: [],
  limit: 3,
};

describe('KnowledgeRecommendationService', () => {
  it('hydrates only exact stable mapped article ids for the requested locale', async () => {
    const listPublishedCandidatesByArticleIds = vi.fn(async () => [candidate]);
    const service = new KnowledgeRecommendationService({
      listPublishedCandidatesByArticleIds,
    });

    const result = await service.select(selectionInput);

    expect(listPublishedCandidatesByArticleIds).toHaveBeenCalledWith({
      articleIds: [ARTICLE],
      locale: 'en',
    });
    expect(result.recommendations[0]?.article.articleVersionId).toBe(VERSION);
  });

  it('does not query the repository when no active compatible mapping exists', async () => {
    const listPublishedCandidatesByArticleIds = vi.fn(async () => [candidate]);
    const service = new KnowledgeRecommendationService({
      listPublishedCandidatesByArticleIds,
    });
    const deprecated = {
      ...selectionInput,
      rules: selectionInput.rules.map((rule) => ({
        ...rule,
        status: 'deprecated' as const,
      })),
    };

    const result = await service.select(deprecated);

    expect(result.recommendations).toEqual([]);
    expect(listPublishedCandidatesByArticleIds).not.toHaveBeenCalled();
  });
});
