import { z } from 'zod';

import {
  knowledgeArticleFormatSchema,
  knowledgeEvidenceStrengthSchema,
  knowledgeLocaleSchema,
  knowledgeQuizOptionSchema,
  knowledgeRiskTierSchema,
  knowledgeSourceSchema,
} from './contracts.js';

export const KNOWLEDGE_EDITORIAL_SCHEMA_VERSION =
  'knowledge-editorial-v1' as const;

const editorialLocalIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z][a-z0-9_]*$/);

const addUniqueIssue = (
  values: readonly string[],
  ctx: z.RefinementCtx,
  path: (string | number)[],
  message: string,
): void => {
  if (new Set(values).size !== values.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
  }
};

export const knowledgeEditorialSectionKindSchema = z.enum([
  'overview',
  'mechanism',
  'evidence',
  'practical_application',
  'uncertainty',
  'misconceptions',
  'summary',
]);

export const knowledgeEditorialEvidenceExcerptSchema = z
  .object({
    id: editorialLocalIdSchema,
    sourceId: z.string().uuid(),
    text: z.string().trim().min(1).max(3_000),
    locator: z.string().trim().min(1).max(500).nullable(),
  })
  .strict();

export const knowledgeEditorialEvidencePackSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_EDITORIAL_SCHEMA_VERSION),
    articleId: z.string().uuid(),
    locale: knowledgeLocaleSchema,
    format: knowledgeArticleFormatSchema,
    riskTier: knowledgeRiskTierSchema,
    primaryConceptId: z.string().trim().min(1).max(80),
    conceptIds: z.array(z.string().trim().min(1).max(80)).min(1).max(24),
    learningObjectives: z
      .array(z.string().trim().min(1).max(400))
      .min(1)
      .max(8),
    requiredSections: z
      .array(knowledgeEditorialSectionKindSchema)
      .min(1)
      .max(7),
    sources: z.array(knowledgeSourceSchema).min(1).max(48),
    excerpts: z.array(knowledgeEditorialEvidenceExcerptSchema).min(1).max(96),
  })
  .strict()
  .superRefine((pack, ctx) => {
    addUniqueIssue(
      pack.conceptIds,
      ctx,
      ['conceptIds'],
      'Editorial concept ids must be unique.',
    );
    addUniqueIssue(
      pack.requiredSections,
      ctx,
      ['requiredSections'],
      'Editorial required sections must be unique.',
    );
    addUniqueIssue(
      pack.sources.map((source) => source.id),
      ctx,
      ['sources'],
      'Editorial source ids must be unique.',
    );
    addUniqueIssue(
      pack.excerpts.map((excerpt) => excerpt.id),
      ctx,
      ['excerpts'],
      'Editorial excerpt ids must be unique.',
    );
  });

export const knowledgeEditorialDraftClaimSchema = z
  .object({
    id: editorialLocalIdSchema,
    text: z.string().trim().min(1).max(1_200),
    evidenceStrength: knowledgeEvidenceStrengthSchema,
    sourceIds: z.array(z.string().uuid()).min(1).max(24),
  })
  .strict()
  .superRefine((claim, ctx) => {
    addUniqueIssue(
      claim.sourceIds,
      ctx,
      ['sourceIds'],
      'Editorial claim source ids must be unique.',
    );
  });

export const knowledgeEditorialDraftSectionSchema = z
  .object({
    kind: knowledgeEditorialSectionKindSchema,
    heading: z.string().trim().min(1).max(160),
    bodyMarkdown: z.string().trim().min(1).max(20_000),
  })
  .strict();

export const knowledgeEditorialArticleDraftSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_EDITORIAL_SCHEMA_VERSION),
    title: z.string().trim().min(1).max(240),
    summary: z.string().trim().min(1).max(800),
    sections: z.array(knowledgeEditorialDraftSectionSchema).min(1).max(7),
    claims: z.array(knowledgeEditorialDraftClaimSchema).min(1).max(80),
  })
  .strict()
  .superRefine((draft, ctx) => {
    addUniqueIssue(
      draft.sections.map((section) => section.kind),
      ctx,
      ['sections'],
      'Editorial draft section kinds must be unique.',
    );
    addUniqueIssue(
      draft.claims.map((claim) => claim.id),
      ctx,
      ['claims'],
      'Editorial draft claim ids must be unique.',
    );
  });

export const knowledgeEditorialClaimVerificationSchema = z
  .object({
    claimId: editorialLocalIdSchema,
    verdict: z.enum(['supported', 'unsupported', 'needs_human_review']),
    supportingSourceIds: z.array(z.string().uuid()).max(24),
    issueCodes: z
      .array(
        z.enum([
          'insufficient_evidence',
          'source_mismatch',
          'overstated_strength',
          'ambiguous_claim',
          'medical_review_required',
        ]),
      )
      .max(8),
  })
  .strict()
  .superRefine((verification, ctx) => {
    addUniqueIssue(
      verification.supportingSourceIds,
      ctx,
      ['supportingSourceIds'],
      'Editorial verification source ids must be unique.',
    );
    if (
      verification.verdict === 'supported' &&
      verification.supportingSourceIds.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['supportingSourceIds'],
        message: 'Supported verification requires a supporting source.',
      });
    }
    if (
      verification.verdict === 'supported' &&
      verification.issueCodes.length > 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['issueCodes'],
        message: 'Supported verification cannot include issue codes.',
      });
    }
  });

export const knowledgeEditorialClaimVerificationSetSchema = z
  .array(knowledgeEditorialClaimVerificationSchema)
  .min(1)
  .max(80)
  .superRefine((items, ctx) => {
    addUniqueIssue(
      items.map((item) => item.claimId),
      ctx,
      [],
      'Editorial claim verifications must contain one record per claim id.',
    );
  });

export const knowledgeEditorialQuizDraftItemSchema = z
  .object({
    id: editorialLocalIdSchema,
    conceptIds: z.array(z.string().trim().min(1).max(80)).min(1).max(8),
    claimIds: z.array(editorialLocalIdSchema).min(1).max(8),
    questionType: z.enum([
      'recall',
      'understanding',
      'application',
      'misconception',
    ]),
    question: z.string().trim().min(1).max(1_000),
    options: z.array(knowledgeQuizOptionSchema).length(4),
    correctOptionId: z.string().trim().min(1).max(16),
  })
  .strict()
  .superRefine((item, ctx) => {
    const optionIds = item.options.map((option) => option.id);
    addUniqueIssue(
      optionIds,
      ctx,
      ['options'],
      'Editorial quiz option ids must be unique.',
    );
    addUniqueIssue(
      item.conceptIds,
      ctx,
      ['conceptIds'],
      'Editorial quiz concept ids must be unique.',
    );
    addUniqueIssue(
      item.claimIds,
      ctx,
      ['claimIds'],
      'Editorial quiz claim ids must be unique.',
    );
    if (!optionIds.includes(item.correctOptionId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctOptionId'],
        message: 'Editorial quiz correct answer must reference an option.',
      });
    }
  });

export const knowledgeEditorialQuizDraftSchema = z
  .object({
    schemaVersion: z.literal(KNOWLEDGE_EDITORIAL_SCHEMA_VERSION),
    items: z.array(knowledgeEditorialQuizDraftItemSchema).min(1).max(80),
  })
  .strict()
  .superRefine((draft, ctx) => {
    addUniqueIssue(
      draft.items.map((item) => item.id),
      ctx,
      ['items'],
      'Editorial quiz item ids must be unique.',
    );
  });

export const knowledgeEditorialQuizValidationSchema = z
  .object({
    quizItemId: editorialLocalIdSchema,
    verdict: z.enum(['valid', 'invalid', 'needs_human_review']),
    issueCodes: z
      .array(
        z.enum([
          'multiple_correct_answers',
          'no_correct_answer',
          'not_grounded_in_claim',
          'ambiguous_wording',
          'weak_distractors',
          'missing_context',
          'medical_review_required',
        ]),
      )
      .max(8),
  })
  .strict()
  .superRefine((validation, ctx) => {
    if (validation.verdict === 'valid' && validation.issueCodes.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['issueCodes'],
        message: 'Valid quiz validation cannot include issue codes.',
      });
    }
  });

export const knowledgeEditorialQuizValidationSetSchema = z
  .array(knowledgeEditorialQuizValidationSchema)
  .min(1)
  .max(80)
  .superRefine((items, ctx) => {
    addUniqueIssue(
      items.map((item) => item.quizItemId),
      ctx,
      [],
      'Editorial quiz validations must contain one record per quiz item id.',
    );
  });

export type KnowledgeEditorialSectionKind = z.infer<
  typeof knowledgeEditorialSectionKindSchema
>;
export type KnowledgeEditorialEvidencePack = z.infer<
  typeof knowledgeEditorialEvidencePackSchema
>;
export type KnowledgeEditorialArticleDraft = z.infer<
  typeof knowledgeEditorialArticleDraftSchema
>;
export type KnowledgeEditorialClaimVerification = z.infer<
  typeof knowledgeEditorialClaimVerificationSchema
>;
export type KnowledgeEditorialQuizDraft = z.infer<
  typeof knowledgeEditorialQuizDraftSchema
>;
export type KnowledgeEditorialQuizValidation = z.infer<
  typeof knowledgeEditorialQuizValidationSchema
>;
