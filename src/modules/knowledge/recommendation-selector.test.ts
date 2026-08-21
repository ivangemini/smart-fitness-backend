import { describe, expect, it } from 'vitest';

import {
  KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
  KNOWLEDGE_NORMALIZED_FINDING_SCHEMA_VERSION,
  KNOWLEDGE_RECOMMENDATION_RULE_SCHEMA_VERSION,
  KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
  KNOWLEDGE_SCHEMA_VERSION,
  selectKnowledgeRecommendations,
  type KnowledgeLearningState,
  type KnowledgePublicationCandidate,
  type KnowledgeRecommendationRule,
} from './index.js';

const ARTICLE_A = '11111111-1111-4111-8111-111111111111';
const ARTICLE_B = '22222222-2222-4222-8222-222222222222';
const VERSION_A1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const VERSION_A2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const VERSION_B1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const SOURCE = '33333333-3333-4333-8333-333333333333';
const CLAIM = '44444444-4444-4444-8444-444444444444';
const QUIZ = '55555555-5555-4555-8555-555555555555';
const RUN = '66666666-6666-4666-8666-666666666666';
const RULE_A = '77777777-7777-4777-8777-777777777777';
const RULE_B = '88888888-8888-4888-8888-888888888888';
const NOW = '2026-08-20T18:00:00.000Z';

const candidate = (input: {
  articleId: string;
  versionId: string;
  version: number;
  slug: string;
  riskTier?: 'tier_1' | 'tier_3';
  humanReviewed?: boolean;
  allowlisted?: boolean;
}): KnowledgePublicationCandidate => {
  const humanReviewed = input.humanReviewed ?? false;
  return {
    article: {
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      id: input.articleId,
      slug: input.slug,
      primaryConceptId: 'training_basics',
      category: 'training',
      format: 'quick_lesson',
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
      title: `Article ${input.version}`,
      summary: `Summary ${input.version}`,
      bodyMarkdown: '# Body',
      reviewState: 'approved',
      humanReviewed,
      createdAt: '2026-08-01T00:00:00.000Z',
      publishedAt: '2026-08-10T00:00:00.000Z',
    },
    claims: [
      {
        schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
        id: CLAIM,
        articleVersionId: input.versionId,
        text: 'Reviewed claim.',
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
        publishedAt: '2026-01-01T00:00:00.000Z',
        url: 'https://example.com/source',
        doi: null,
        allowlisted: input.allowlisted ?? true,
      },
    ],
    quizItems: [
      {
        schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
        id: QUIZ,
        articleVersionId: input.versionId,
        conceptIds: ['training_basics'],
        claimIds: [CLAIM],
        questionType: 'understanding',
        question: 'Question?',
        options: ['a', 'b', 'c', 'd'].map((id) => ({
          id,
          label: id.toUpperCase(),
          feedback: `Feedback ${id}`,
        })),
        correctOptionId: 'a',
        reviewState: 'approved',
        humanReviewed,
      },
    ],
  };
};

const finding = (code: string, priority = 50, id = code) => ({
  schemaVersion: KNOWLEDGE_NORMALIZED_FINDING_SCHEMA_VERSION,
  findingId: id,
  findingCode: code,
  findingPolicyVersion: 1,
  priority,
  sourceRunId: RUN,
});

const rule = (input: {
  ruleId: string;
  code: string;
  articleId: string;
  priority?: number;
  status?: 'active' | 'deprecated';
  pinnedArticleVersionId?: string | null;
  allowedRiskTiers?: ('tier_1' | 'tier_2' | 'tier_3')[];
}): KnowledgeRecommendationRule => ({
  schemaVersion: KNOWLEDGE_RECOMMENDATION_RULE_SCHEMA_VERSION,
  ruleId: input.ruleId,
  ruleVersion: 1,
  status: input.status ?? 'active',
  findingCode: input.code,
  minFindingPolicyVersion: 1,
  maxFindingPolicyVersion: 1,
  articleId: input.articleId,
  pinnedArticleVersionId: input.pinnedArticleVersionId ?? null,
  minArticleVersion: null,
  maxArticleVersion: null,
  locales: ['en'],
  allowedRiskTiers: input.allowedRiskTiers ?? ['tier_1'],
  priority: input.priority ?? 50,
  cooldownSeconds: 3_600,
  deliveryWindowSeconds: 86_400,
  maxDeliveriesPerWindow: 3,
});

const state = (input: {
  articleId: string;
  versionId: string;
  version: number;
  value: 'read' | 'understood' | 'refresh_useful';
  latestArticleVersionId?: string | null;
}): KnowledgeLearningState => ({
  schemaVersion: KNOWLEDGE_LEARNING_STATE_SCHEMA_VERSION,
  articleId: input.articleId,
  articleVersionId: input.versionId,
  locale: 'en',
  version: input.version,
  state: input.value,
  evidenceState:
    input.value === 'understood'
      ? 'understood'
      : input.value === 'read' || input.value === 'refresh_useful'
        ? 'read'
        : null,
  readAt: '2026-08-01T00:00:00.000Z',
  understoodAt:
    input.value === 'understood' ? '2026-08-02T00:00:00.000Z' : null,
  understoodQuizItemIds: input.value === 'understood' ? [QUIZ] : [],
  revision: 1,
  contentAvailable: input.value !== 'refresh_useful',
  latestArticleVersionId: input.latestArticleVersionId ?? null,
  latestVersion: input.latestArticleVersionId ? input.version + 1 : null,
  refreshReason: input.latestArticleVersionId
    ? 'newer_published_version'
    : null,
});

const input = (overrides: Record<string, unknown> = {}) => ({
  schemaVersion: KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
  locale: 'en' as const,
  now: NOW,
  findings: [finding('training_signal')],
  rules: [
    rule({
      ruleId: RULE_A,
      code: 'training_signal',
      articleId: ARTICLE_A,
    }),
  ],
  learningStates: [],
  deliveryHistory: [],
  limit: 3,
  ...overrides,
});

describe('selectKnowledgeRecommendations', () => {
  it('fails closed for invalid, unknown, deprecated, and incompatible policy input', () => {
    const a = candidate({
      articleId: ARTICLE_A,
      versionId: VERSION_A1,
      version: 1,
      slug: 'a',
    });
    expect(
      selectKnowledgeRecommendations({ nope: true }, [a]).recommendations,
    ).toEqual([]);
    expect(
      selectKnowledgeRecommendations(
        input({ findings: [finding('unknown')] }),
        [a],
      ).recommendations,
    ).toEqual([]);
    expect(
      selectKnowledgeRecommendations(
        input({
          rules: [
            rule({
              ruleId: RULE_A,
              code: 'training_signal',
              articleId: ARTICLE_A,
              status: 'deprecated',
            }),
          ],
        }),
        [a],
      ).recommendations,
    ).toEqual([]);

    const incompatible = rule({
      ruleId: RULE_A,
      code: 'training_signal',
      articleId: ARTICLE_A,
    });
    incompatible.minFindingPolicyVersion = 2;
    incompatible.maxFindingPolicyVersion = 3;
    expect(
      selectKnowledgeRecommendations(input({ rules: [incompatible] }), [a])
        .recommendations,
    ).toEqual([]);
  });

  it('re-evaluates publication, risk tier, exact pins, and version bounds', () => {
    const unallowlisted = candidate({
      articleId: ARTICLE_A,
      versionId: VERSION_A1,
      version: 1,
      slug: 'a',
      allowlisted: false,
    });
    expect(
      selectKnowledgeRecommendations(input(), [unallowlisted]).recommendations,
    ).toEqual([]);

    const tier3 = candidate({
      articleId: ARTICLE_A,
      versionId: VERSION_A1,
      version: 1,
      slug: 'a',
      riskTier: 'tier_3',
      humanReviewed: false,
    });
    const tier3Rule = rule({
      ruleId: RULE_A,
      code: 'training_signal',
      articleId: ARTICLE_A,
      allowedRiskTiers: ['tier_3'],
    });
    expect(
      selectKnowledgeRecommendations(input({ rules: [tier3Rule] }), [tier3])
        .recommendations,
    ).toEqual([]);

    const eligible = candidate({
      articleId: ARTICLE_A,
      versionId: VERSION_A2,
      version: 2,
      slug: 'a',
    });
    const pinned = rule({
      ruleId: RULE_A,
      code: 'training_signal',
      articleId: ARTICLE_A,
      pinnedArticleVersionId: VERSION_A1,
    });
    expect(
      selectKnowledgeRecommendations(input({ rules: [pinned] }), [eligible])
        .recommendations,
    ).toEqual([]);

    const bounded = rule({
      ruleId: RULE_A,
      code: 'training_signal',
      articleId: ARTICLE_A,
    });
    bounded.maxArticleVersion = 1;
    expect(
      selectKnowledgeRecommendations(input({ rules: [bounded] }), [eligible])
        .recommendations,
    ).toEqual([]);
  });

  it('uses finding priority, rule priority, and learning relevance deterministically', () => {
    const a = candidate({
      articleId: ARTICLE_A,
      versionId: VERSION_A1,
      version: 1,
      slug: 'a',
    });
    const b = candidate({
      articleId: ARTICLE_B,
      versionId: VERSION_B1,
      version: 1,
      slug: 'b',
    });
    const result = selectKnowledgeRecommendations(
      input({
        findings: [finding('low', 20), finding('high', 90)],
        rules: [
          rule({
            ruleId: RULE_A,
            code: 'low',
            articleId: ARTICLE_A,
            priority: 100,
          }),
          rule({
            ruleId: RULE_B,
            code: 'high',
            articleId: ARTICLE_B,
            priority: 1,
          }),
        ],
      }),
      [a, b],
    );
    expect(
      result.recommendations.map((item) => item.article.articleId),
    ).toEqual([ARTICLE_B, ARTICLE_A]);
  });

  it('suppresses understood, deprioritizes read, and promotes a newer refresh target', () => {
    const a2 = candidate({
      articleId: ARTICLE_A,
      versionId: VERSION_A2,
      version: 2,
      slug: 'a',
    });
    const b1 = candidate({
      articleId: ARTICLE_B,
      versionId: VERSION_B1,
      version: 1,
      slug: 'b',
    });
    const rules = [
      rule({
        ruleId: RULE_A,
        code: 'training_signal',
        articleId: ARTICLE_A,
      }),
      rule({
        ruleId: RULE_B,
        code: 'training_signal',
        articleId: ARTICLE_B,
      }),
    ];
    const refresh = state({
      articleId: ARTICLE_A,
      versionId: VERSION_A1,
      version: 1,
      value: 'refresh_useful',
      latestArticleVersionId: VERSION_A2,
    });
    const read = state({
      articleId: ARTICLE_B,
      versionId: VERSION_B1,
      version: 1,
      value: 'read',
    });
    const result = selectKnowledgeRecommendations(
      input({ rules, learningStates: [refresh, read] }),
      [a2, b1],
    );
    expect(
      result.recommendations.map((item) => item.article.articleId),
    ).toEqual([ARTICLE_A, ARTICLE_B]);

    const understood = state({
      articleId: ARTICLE_A,
      versionId: VERSION_A2,
      version: 2,
      value: 'understood',
    });
    expect(
      selectKnowledgeRecommendations(
        input({ rules, learningStates: [refresh, understood, read] }),
        [a2, b1],
      ).recommendations.map((item) => item.article.articleId),
    ).toEqual([ARTICLE_B]);
  });

  it('applies exact-version cooldown and frequency without suppressing a newer version from old delivery', () => {
    const a2 = candidate({
      articleId: ARTICLE_A,
      versionId: VERSION_A2,
      version: 2,
      slug: 'a',
    });
    const recentOldVersion = {
      articleVersionId: VERSION_A1,
      deliveredAt: '2026-08-20T17:50:00.000Z',
    };
    expect(
      selectKnowledgeRecommendations(
        input({ deliveryHistory: [recentOldVersion] }),
        [a2],
      ).recommendations,
    ).toHaveLength(1);

    const recentCurrent = {
      articleVersionId: VERSION_A2,
      deliveredAt: '2026-08-20T17:50:00.000Z',
    };
    expect(
      selectKnowledgeRecommendations(
        input({ deliveryHistory: [recentCurrent] }),
        [a2],
      ).recommendations,
    ).toEqual([]);

    const frequencyRule = rule({
      ruleId: RULE_A,
      code: 'training_signal',
      articleId: ARTICLE_A,
    });
    frequencyRule.cooldownSeconds = 0;
    frequencyRule.maxDeliveriesPerWindow = 2;
    const history = [
      {
        articleVersionId: VERSION_A2,
        deliveredAt: '2026-08-20T16:00:00.000Z',
      },
      {
        articleVersionId: VERSION_A2,
        deliveredAt: '2026-08-20T15:00:00.000Z',
      },
    ];
    expect(
      selectKnowledgeRecommendations(
        input({ rules: [frequencyRule], deliveryHistory: history }),
        [a2],
      ).recommendations,
    ).toEqual([]);
  });

  it('deduplicates one exact article version and returns presentation-safe metadata only', () => {
    const a = candidate({
      articleId: ARTICLE_A,
      versionId: VERSION_A1,
      version: 1,
      slug: 'a',
    });
    const result = selectKnowledgeRecommendations(
      input({
        findings: [
          finding('signal_one', 80, 'one'),
          finding('signal_two', 70, 'two'),
        ],
        rules: [
          rule({
            ruleId: RULE_A,
            code: 'signal_one',
            articleId: ARTICLE_A,
          }),
          rule({
            ruleId: RULE_B,
            code: 'signal_two',
            articleId: ARTICLE_A,
          }),
        ],
      }),
      [a],
    );
    expect(result.recommendations).toHaveLength(1);
    expect(result.recommendations[0]?.reasonFindingCodes).toEqual([
      'signal_one',
      'signal_two',
    ]);
    expect(result.recommendations[0]).not.toHaveProperty('ruleId');
    expect(result.recommendations[0]).not.toHaveProperty('quizItems');
    expect(JSON.stringify(result)).not.toContain('correctOptionId');
  });
});
