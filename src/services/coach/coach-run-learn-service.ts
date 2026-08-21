import type { Database } from '../../db/client.js';
import { deriveCoachKnowledgeFindings } from '../../modules/coach/knowledge-finding-authority.js';
import {
  KNOWLEDGE_NORMALIZED_FINDING_SCHEMA_VERSION,
  KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
  type KnowledgeNormalizedFinding,
  type KnowledgeRecommendationRule,
  type KnowledgeRecommendationSelectionResult,
} from '../../modules/knowledge/index.js';
import { KnowledgeLearningStateRepository } from '../../repositories/knowledge-learning-state-repository.js';
import { KnowledgeReadRepository } from '../../repositories/knowledge-read-repository.js';
import { KnowledgeLearningStateService } from '../knowledge/knowledge-learning-state-service.js';
import { KnowledgeRecommendationService } from '../knowledge/knowledge-recommendation-service.js';
import {
  createCoachRunTrustService,
  type CoachRunTrustEnvelope,
  type CoachRunTrustService,
} from './coach-run-trust-service.js';

/**
 * Content authority is deliberately empty until reviewed canonical article ids
 * are committed. Adding a rule here is an editorial/publication action and must
 * use a stable canonical article id; runtime code must never invent one.
 */
export const REVIEWED_COACH_KNOWLEDGE_RECOMMENDATION_RULES = Object.freeze(
  [] as KnowledgeRecommendationRule[],
) as readonly KnowledgeRecommendationRule[];

export type CoachRunLearnEnvelope = CoachRunTrustEnvelope & {
  learn?: KnowledgeRecommendationSelectionResult;
};

export type CoachRunLearnService = {
  getRun(input: {
    userId: string;
    runId: string;
    locale: 'en' | 'ru';
  }): Promise<CoachRunLearnEnvelope>;
};

type RecommendationSelector = Pick<KnowledgeRecommendationService, 'select'>;
type LearningStateReader = Pick<KnowledgeLearningStateService, 'list'>;

type CoachRunLearnServiceOptions = {
  trustService?: CoachRunTrustService;
  recommendationService?: RecommendationSelector;
  learningService?: LearningStateReader;
  rules?: readonly KnowledgeRecommendationRule[];
  now?: () => Date;
};

const normalizeFindings = (
  value: unknown,
): KnowledgeNormalizedFinding[] =>
  deriveCoachKnowledgeFindings(value).map((finding) => ({
    schemaVersion: KNOWLEDGE_NORMALIZED_FINDING_SCHEMA_VERSION,
    findingId: finding.findingId,
    findingCode: finding.findingCode,
    findingPolicyVersion: finding.findingPolicyVersion,
    priority: finding.priority,
    sourceRunId: finding.sourceRunId,
  }));

export const createCoachRunLearnService = (
  db: Database,
  options: CoachRunLearnServiceOptions = {},
): CoachRunLearnService => {
  const reader = new KnowledgeReadRepository(db);
  const trustService = options.trustService ?? createCoachRunTrustService(db);
  const recommendationService =
    options.recommendationService ?? new KnowledgeRecommendationService(reader);
  const learningService =
    options.learningService ??
    new KnowledgeLearningStateService(
      reader,
      new KnowledgeLearningStateRepository(db),
    );
  const rules = options.rules ?? REVIEWED_COACH_KNOWLEDGE_RECOMMENDATION_RULES;
  const now = options.now ?? (() => new Date());

  return {
    getRun: async ({ userId, runId, locale }) => {
      const run = await trustService.getRun(userId, runId);

      try {
        const findings = normalizeFindings(run);
        if (findings.length === 0 || rules.length === 0) return run;

        const learning = await learningService.list({ userId, limit: 500 });
        const learn = await recommendationService.select({
          schemaVersion: KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION,
          locale,
          now: now().toISOString(),
          findings,
          rules,
          learningStates: learning.states,
          deliveryHistory: [],
          limit: 3,
        });

        return learn.recommendations.length > 0 ? { ...run, learn } : run;
      } catch {
        // Learn is an optional projection. Its failure must never make an
        // otherwise valid persisted Coach run unavailable.
        return run;
      }
    },
  };
};
