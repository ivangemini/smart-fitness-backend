import { describe, expect, it, vi } from 'vitest';

import type { Database } from '../../db/client.js';
import { COMBINED_COACH_REVIEW_POLICY_VERSION } from '../../modules/coach/workers/combined-coach-review.worker.js';
import type {
  KnowledgeRecommendationRule,
  KnowledgeRecommendationSelectionResult,
} from '../../modules/knowledge/index.js';
import type { KnowledgeLearningStateService } from '../knowledge/knowledge-learning-state-service.js';
import type { KnowledgeRecommendationService } from '../knowledge/knowledge-recommendation-service.js';
import type {
  CoachRunTrustEnvelope,
  CoachRunTrustService,
} from './coach-run-trust-service.js';
import { createCoachRunLearnService } from './coach-run-learn-service.js';

const runId = '11111111-1111-4111-8111-111111111111';
const articleId = '22222222-2222-4222-8222-222222222222';
const articleVersionId = '33333333-3333-4333-8333-333333333333';

const trustedCombinedRun = (): CoachRunTrustEnvelope =>
  ({
    run: {
      id: runId,
      domain: 'combined',
      requestType: 'combined_review',
      status: 'completed',
      policyVersions: {
        finalGuardrail: COMBINED_COACH_REVIEW_POLICY_VERSION,
      },
      result: {
        kind: 'combined-coach-review',
        review: {
          policyVersion: COMBINED_COACH_REVIEW_POLICY_VERSION,
          issues: [
            {
              code: 'COMBINED_NUTRITION_COVERAGE_PARTIAL',
              severity: 'warning',
              domain: 'nutrition',
              message: 'Nutrition coverage is partial.',
            },
          ],
        },
        childRunIds: {},
      },
    },
    agentRuns: [],
    trust: {
      schemaVersion: 1,
      overallState: 'not_applicable',
      applications: [],
    },
    inputSummary: {
      schemaVersion: 1,
      sources: [],
    },
  }) as unknown as CoachRunTrustEnvelope;

const rule: KnowledgeRecommendationRule = {
  schemaVersion: 'knowledge-recommendation-rule-v1',
  ruleId: '44444444-4444-4444-8444-444444444444',
  ruleVersion: 1,
  status: 'active',
  findingCode: 'combined_nutrition_coverage_partial',
  minFindingPolicyVersion: 1,
  maxFindingPolicyVersion: null,
  articleId,
  pinnedArticleVersionId: null,
  minArticleVersion: null,
  maxArticleVersion: null,
  locales: ['en'],
  allowedRiskTiers: ['tier_1'],
  priority: 50,
  cooldownSeconds: 0,
  deliveryWindowSeconds: 86_400,
  maxDeliveriesPerWindow: 4,
};

const learn: KnowledgeRecommendationSelectionResult = {
  schemaVersion: 'knowledge-recommendation-v1',
  recommendations: [
    {
      schemaVersion: 'knowledge-recommendation-v1',
      article: {
        schemaVersion: 'knowledge-v1',
        articleId,
        articleVersionId,
        slug: 'nutrition-basics',
        locale: 'en',
        version: 1,
        primaryConceptId: 'nutrition_basics',
        conceptIds: ['nutrition_basics'],
        category: 'nutrition',
        format: 'quick_lesson',
        riskTier: 'tier_1',
        title: 'Nutrition basics',
        summary: 'Reviewed nutrition basics.',
        publishedAt: '2026-08-21T00:00:00.000Z',
      },
      reasonFindingCodes: ['combined_nutrition_coverage_partial'],
    },
  ],
};

const trustServiceFor = (run: CoachRunTrustEnvelope): CoachRunTrustService => ({
  getRun: async () => run,
});

const learningService = (): Pick<KnowledgeLearningStateService, 'list'> => ({
  list: async () => ({
    schemaVersion: 'knowledge-learning-state-v1',
    states: [],
  }),
});

describe('Coach run Learn host', () => {
  it('is inert while the reviewed mapping registry is empty', async () => {
    const run = trustedCombinedRun();
    const select = vi.fn();
    const list = vi.fn();
    const service = createCoachRunLearnService({} as Database, {
      trustService: trustServiceFor(run),
      recommendationService: { select } as Pick<
        KnowledgeRecommendationService,
        'select'
      >,
      learningService: { list } as Pick<KnowledgeLearningStateService, 'list'>,
    });

    await expect(service.getRun('user-1', runId)).resolves.toBe(run);
    expect(select).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });

  it('normalizes trusted findings and attaches a reviewed recommendation projection', async () => {
    const run = trustedCombinedRun();
    const select = vi.fn(async (input: unknown) => {
      expect(input).toMatchObject({
        schemaVersion: 'knowledge-recommendation-v1',
        locale: 'en',
        findings: [
          {
            schemaVersion: 'knowledge-normalized-finding-v1',
            findingId: `${runId}:combined_nutrition_coverage_partial`,
            findingCode: 'combined_nutrition_coverage_partial',
            findingPolicyVersion: 1,
            priority: 40,
            sourceRunId: runId,
          },
        ],
        rules: [rule],
        learningStates: [],
        deliveryHistory: [],
        limit: 3,
      });
      return learn;
    });
    const service = createCoachRunLearnService({} as Database, {
      trustService: trustServiceFor(run),
      recommendationService: { select },
      learningService: learningService(),
      rules: [rule],
      now: () => new Date('2026-08-21T12:00:00.000Z'),
    });

    await expect(service.getRun('user-1', runId)).resolves.toEqual({
      ...run,
      learn,
    });
  });

  it('fails open for an optional Learn projection error', async () => {
    const run = trustedCombinedRun();
    const service = createCoachRunLearnService({} as Database, {
      trustService: trustServiceFor(run),
      recommendationService: {
        select: async () => {
          throw new Error('Knowledge unavailable');
        },
      },
      learningService: learningService(),
      rules: [rule],
    });

    await expect(service.getRun('user-1', runId)).resolves.toBe(run);
  });
});
