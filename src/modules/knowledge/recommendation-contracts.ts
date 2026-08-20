import { z } from 'zod';

import {
  knowledgeLocaleSchema,
  knowledgeRiskTierSchema,
} from './contracts.js';
import { knowledgeLearningStateSchema } from './learning-state.js';
import { publishedKnowledgeArticleSummarySchema } from './reader-contracts.js';

export const KNOWLEDGE_NORMALIZED_FINDING_SCHEMA_VERSION =
  'knowledge-normalized-finding-v1' as const;
export const KNOWLEDGE_RECOMMENDATION_RULE_SCHEMA_VERSION =
  'knowledge-recommendation-rule-v1' as const;
export const KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION =
  'knowledge-recommendation-v1' as const;

export const knowledgeRecommendationFindingCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/);

export const knowledgeNormalizedFindingSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_NORMALIZED_FINDING_SCHEMA_VERSION),
    findingId: z.string().trim().min(1).max(120),
    findingCode: knowledgeRecommendationFindingCodeSchema,
    findingPolicyVersion: z.number().int().positive(),
    priority: z.number().int().min(0).max(100),
    sourceRunId: z.string().uuid(),
  })
  .strict();

export const knowledgeRecommendationRuleStatusSchema = z.enum([
  'active',
  'deprecated',
]);

export const knowledgeRecommendationRuleSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_RECOMMENDATION_RULE_SCHEMA_VERSION),
    ruleId: z.string().uuid(),
    ruleVersion: z.number().int().positive(),
    status: knowledgeRecommendationRuleStatusSchema,
    findingCode: knowledgeRecommendationFindingCodeSchema,
    minFindingPolicyVersion: z.number().int().positive(),
    maxFindingPolicyVersion: z.number().int().positive().nullable(),
    articleId: z.string().uuid(),
    pinnedArticleVersionId: z.string().uuid().nullable(),
    minArticleVersion: z.number().int().positive().nullable(),
    maxArticleVersion: z.number().int().positive().nullable(),
    locales: z.array(knowledgeLocaleSchema).min(1).max(2),
    allowedRiskTiers: z.array(knowledgeRiskTierSchema).min(1).max(3),
    priority: z.number().int().min(0).max(100),
    cooldownSeconds: z.number().int().nonnegative().safe(),
    deliveryWindowSeconds: z.number().int().positive().safe(),
    maxDeliveriesPerWindow: z.number().int().positive().max(100),
  })
  .strict()
  .superRefine((rule, ctx) => {
    if (
      rule.maxFindingPolicyVersion !== null &&
      rule.maxFindingPolicyVersion < rule.minFindingPolicyVersion
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxFindingPolicyVersion'],
        message: 'Maximum finding policy version must not be below minimum.',
      });
    }
    if (
      rule.minArticleVersion !== null &&
      rule.maxArticleVersion !== null &&
      rule.maxArticleVersion < rule.minArticleVersion
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxArticleVersion'],
        message: 'Maximum article version must not be below minimum.',
      });
    }
    if (new Set(rule.locales).size !== rule.locales.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['locales'],
        message: 'Rule locales must be unique.',
      });
    }
    if (new Set(rule.allowedRiskTiers).size !== rule.allowedRiskTiers.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['allowedRiskTiers'],
        message: 'Allowed risk tiers must be unique.',
      });
    }
  });

export const knowledgeRecommendationDeliverySchema = z
  .object({
    articleVersionId: z.string().uuid(),
    deliveredAt: z.string().datetime(),
  })
  .strict();

export const knowledgeRecommendationSelectionInputSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION),
    locale: knowledgeLocaleSchema,
    now: z.string().datetime(),
    findings: z.array(knowledgeNormalizedFindingSchema).min(1).max(64),
    rules: z.array(knowledgeRecommendationRuleSchema).max(1_000),
    learningStates: z.array(knowledgeLearningStateSchema).max(500),
    deliveryHistory: z
      .array(knowledgeRecommendationDeliverySchema)
      .max(1_000),
    limit: z.number().int().positive().max(10),
  })
  .strict()
  .superRefine((input, ctx) => {
    const findingIds = input.findings.map((finding) => finding.findingId);
    if (new Set(findingIds).size !== findingIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['findings'],
        message: 'Finding ids must be unique within one selection snapshot.',
      });
    }
    const ruleKeys = input.rules.map(
      (rule) => `${rule.ruleId}:${rule.ruleVersion}`,
    );
    if (new Set(ruleKeys).size !== ruleKeys.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rules'],
        message: 'Rule id/version pairs must be unique.',
      });
    }
  });

export const knowledgeRecommendationSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION),
    article: publishedKnowledgeArticleSummarySchema,
    reasonFindingCodes: z
      .array(knowledgeRecommendationFindingCodeSchema)
      .min(1)
      .max(8),
  })
  .strict()
  .superRefine((recommendation, ctx) => {
    if (
      new Set(recommendation.reasonFindingCodes).size !==
      recommendation.reasonFindingCodes.length
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reasonFindingCodes'],
        message: 'Recommendation reason finding codes must be unique.',
      });
    }
  });

export const knowledgeRecommendationSelectionResultSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_RECOMMENDATION_SCHEMA_VERSION),
    recommendations: z.array(knowledgeRecommendationSchema).max(10),
  })
  .strict();

export type KnowledgeNormalizedFinding = z.infer<
  typeof knowledgeNormalizedFindingSchema
>;
export type KnowledgeRecommendationRule = z.infer<
  typeof knowledgeRecommendationRuleSchema
>;
export type KnowledgeRecommendationSelectionInput = z.infer<
  typeof knowledgeRecommendationSelectionInputSchema
>;
export type KnowledgeRecommendationSelectionResult = z.infer<
  typeof knowledgeRecommendationSelectionResultSchema
>;
