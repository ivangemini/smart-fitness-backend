import { describe, expect, it, vi } from 'vitest';

import {
  KNOWLEDGE_SCHEMA_VERSION,
  type KnowledgePublicationCandidate,
} from '../../modules/knowledge/index.js';
import type { KnowledgePathCandidate } from '../../repositories/knowledge-path-repository.js';
import { KnowledgePathService } from './knowledge-path-service.js';

const PATH = '11111111-1111-4111-8111-111111111111';
const PATH_VERSION = '22222222-2222-4222-8222-222222222222';
const ARTICLE_A = '33333333-3333-4333-8333-333333333333';
const ARTICLE_B = '44444444-4444-4444-8444-444444444444';
const VERSION_A1 = '55555555-5555-4555-8555-555555555551';
const VERSION_A2 = '55555555-5555-4555-8555-555555555552';
const VERSION_B1 = '66666666-6666-4666-8666-666666666661';
const SOURCE = '77777777-7777-4777-8777-777777777777';
const CLAIM_A = '88888888-8888-4888-8888-888888888881';
const CLAIM_B = '88888888-8888-4888-8888-888888888882';
const QUIZ_A = '99999999-9999-4999-8999-999999999991';
const QUIZ_B = '99999999-9999-4999-8999-999999999992';

const article = (input: {
  articleId: string;
  versionId: string;
  version: number;
  slug: string;
  claimId: string;
  quizId: string;
  riskTier?: 'tier_1' | 'tier_3';
  humanReviewed?: boolean;
}): KnowledgePublicationCandidate => {
  const humanReviewed = input.humanReviewed ?? false;
  return {
    article: {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: input.articleId,
      slug: input.slug,
      primaryConceptId: 'training_basics',
      category: 'training',
      format: 'standard',
      riskTier: input.riskTier ?? 'tier_1',
      createdAt: '2026-08-01T00:00:00.000Z',
    },
    version: {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: input.versionId,
      articleId: input.articleId,
      locale: 'en',
      conceptIds: ['training_basics'],
      version: input.version,
      title: input.slug,
      summary: 'Summary',
      bodyMarkdown: '# Body',
      reviewState: 'approved',
      humanReviewed,
      createdAt: '2026-08-01T00:00:00.000Z',
      publishedAt: '2026-08-10T00:00:00.000Z',
    },
    claims: [
      {
        schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
        id: input.claimId,
        articleVersionId: input.versionId,
        text: 'Claim',
        evidenceStrength: 'strong',
        reviewState: 'approved',
        sourceIds: [SOURCE],
        humanReviewed,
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
        id: input.quizId,
        articleVersionId: input.versionId,
        conceptIds: ['training_basics'],
        claimIds: [input.claimId],
        questionType: 'understanding',
        question: 'Question?',
        options: ['a', 'b', 'c', 'd'].map((id) => ({
          id,
          label: id,
          feedback: id,
        })),
        correctOptionId: 'a',
        reviewState: 'approved',
        humanReviewed,
      },
    ],
  };
};

const pathCandidate = (
  overrides: Partial<KnowledgePathCandidate> = {},
): KnowledgePathCandidate => ({
  path: {
    id: PATH,
    slug: 'training-fundamentals',
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
  },
  version: {
    id: PATH_VERSION,
    pathId: PATH,
    locale: 'en',
    version: 1,
    title: 'Training fundamentals',
    summary: 'A reviewed curriculum.',
    reviewState: 'approved',
    humanReviewed: true,
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
    publishedAt: new Date('2026-08-12T00:00:00.000Z'),
  },
  steps: [
    {
      pathVersionId: PATH_VERSION,
      position: 1,
      articleId: ARTICLE_A,
      articleVersionId: VERSION_A1,
    },
    {
      pathVersionId: PATH_VERSION,
      position: 2,
      articleId: ARTICLE_B,
      articleVersionId: VERSION_B1,
    },
  ],
  ...overrides,
});

const currentArticles = () => [
  article({
    articleId: ARTICLE_A,
    versionId: VERSION_A1,
    version: 1,
    slug: 'article-a',
    claimId: CLAIM_A,
    quizId: QUIZ_A,
  }),
  article({
    articleId: ARTICLE_B,
    versionId: VERSION_B1,
    version: 1,
    slug: 'article-b',
    claimId: CLAIM_B,
    quizId: QUIZ_B,
  }),
];

describe('KnowledgePathService', () => {
  it('returns only exact current publication-eligible steps in reviewed order', async () => {
    const paths = {
      listPublishedCandidates: vi.fn(async () => [pathCandidate()]),
      getPublishedCandidateBySlug: vi.fn(async () => pathCandidate()),
    };
    const articles = {
      listPublishedCandidatesByArticleIds: vi.fn(async () => currentArticles()),
    };
    const service = new KnowledgePathService(paths, articles);

    const detail = await service.getBySlug({
      slug: 'training-fundamentals',
      locale: 'en',
    });

    expect(articles.listPublishedCandidatesByArticleIds).toHaveBeenCalledWith({
      articleIds: [ARTICLE_A, ARTICLE_B],
      locale: 'en',
    });
    expect(detail?.steps.map((step) => step.article.articleVersionId)).toEqual([
      VERSION_A1,
      VERSION_B1,
    ]);
    expect(detail?.steps.map((step) => step.position)).toEqual([1, 2]);
  });

  it('fails closed when a material article update supersedes an exact path step', async () => {
    const paths = {
      listPublishedCandidates: vi.fn(async () => [pathCandidate()]),
      getPublishedCandidateBySlug: vi.fn(async () => pathCandidate()),
    };
    const articles = {
      listPublishedCandidatesByArticleIds: vi.fn(async () => [
        article({
          articleId: ARTICLE_A,
          versionId: VERSION_A2,
          version: 2,
          slug: 'article-a',
          claimId: CLAIM_A,
          quizId: QUIZ_A,
        }),
        currentArticles()[1]!,
      ]),
    };
    const service = new KnowledgePathService(paths, articles);

    await expect(
      service.getBySlug({ slug: 'training-fundamentals', locale: 'en' }),
    ).resolves.toBeNull();
  });

  it('fails closed for gaps, duplicate article identities, or non-human-reviewed path versions', async () => {
    const invalidCandidates = [
      pathCandidate({
        steps: [
          {
            pathVersionId: PATH_VERSION,
            position: 1,
            articleId: ARTICLE_A,
            articleVersionId: VERSION_A1,
          },
          {
            pathVersionId: PATH_VERSION,
            position: 3,
            articleId: ARTICLE_B,
            articleVersionId: VERSION_B1,
          },
        ],
      }),
      pathCandidate({
        steps: [
          {
            pathVersionId: PATH_VERSION,
            position: 1,
            articleId: ARTICLE_A,
            articleVersionId: VERSION_A1,
          },
          {
            pathVersionId: PATH_VERSION,
            position: 2,
            articleId: ARTICLE_A,
            articleVersionId: VERSION_A2,
          },
        ],
      }),
      pathCandidate({
        version: { ...pathCandidate().version, humanReviewed: false },
      }),
    ];

    for (const candidate of invalidCandidates) {
      const service = new KnowledgePathService(
        {
          listPublishedCandidates: vi.fn(async () => [candidate]),
          getPublishedCandidateBySlug: vi.fn(async () => candidate),
        },
        {
          listPublishedCandidatesByArticleIds: vi.fn(async () =>
            currentArticles(),
          ),
        },
      );
      await expect(
        service.getBySlug({ slug: 'training-fundamentals', locale: 'en' }),
      ).resolves.toBeNull();
    }
  });

  it('preserves Tier-3 human-review publication authority and returns no fallback', async () => {
    const tier3 = article({
      articleId: ARTICLE_A,
      versionId: VERSION_A1,
      version: 1,
      slug: 'article-a',
      claimId: CLAIM_A,
      quizId: QUIZ_A,
      riskTier: 'tier_3',
      humanReviewed: false,
    });
    const service = new KnowledgePathService(
      {
        listPublishedCandidates: vi.fn(async () => [pathCandidate()]),
        getPublishedCandidateBySlug: vi.fn(async () => pathCandidate()),
      },
      {
        listPublishedCandidatesByArticleIds: vi.fn(async () => [
          tier3,
          currentArticles()[1]!,
        ]),
      },
    );

    await expect(
      service.getBySlug({ slug: 'training-fundamentals', locale: 'en' }),
    ).resolves.toBeNull();
  });
});
