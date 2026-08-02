import { z } from 'zod';

import {
  MODERATION_CONFIDENCE_BANDS,
  MODERATION_SEVERITY_BANDS,
  type ContentModerationOutcome,
} from '../content-moderation/contracts.js';
import { SOCIAL_MEDIA_ASSET_TYPES } from '../social-media/contracts.js';

export const MEDIA_MODERATION_SCHEMA_VERSION = 1 as const;
export const MEDIA_MODERATION_POLICY_VERSION = 'social-image-v1' as const;
export const MEDIA_CLASSIFIER_PARSER_VERSION = 1 as const;
export const MEDIA_OCR_PARSER_VERSION = 1 as const;

export const MEDIA_MODERATION_CATEGORIES = [
  'sexual_explicit',
  'nudity',
  'sexualized_presentation',
  'possible_minor_safety',
  'graphic_violence',
  'hate_symbol',
  'self_harm',
  'personal_data',
  'spam_or_scam',
] as const;
export type MediaModerationCategory =
  (typeof MEDIA_MODERATION_CATEGORIES)[number];

export const MEDIA_FITNESS_CONTEXTS = [
  'adult_gym_photo',
  'sportswear',
  'fitness_pose',
  'bodybuilding_stage',
  'progress_photo',
] as const;
export type MediaFitnessContext = (typeof MEDIA_FITNESS_CONTEXTS)[number];

export const MEDIA_RISK_CONTEXTS = [
  'erotic_context',
  'sexual_activity',
] as const;
export type MediaRiskContext = (typeof MEDIA_RISK_CONTEXTS)[number];

export const MEDIA_MODERATION_REASON_CODES = [
  'explicit_sexual_content',
  'sexualized_minor_safety',
  'graphic_violent_content',
  'hateful_symbol',
  'self_harm_content',
  'personal_data_exposure',
  'spam_or_scam',
  'ambiguous_nudity',
  'ambiguous_sensitive_context',
  'ocr_rejected',
  'ocr_review_required',
  'classifier_unavailable',
  'classifier_timeout',
  'classifier_invalid_result',
  'classifier_failed',
  'ocr_unavailable',
  'ocr_timeout',
  'ocr_invalid_result',
  'ocr_failed',
] as const;
export type MediaModerationReasonCode =
  (typeof MEDIA_MODERATION_REASON_CODES)[number];

export const MEDIA_MODERATION_FAILURE_CODES = [
  'classifier_unavailable',
  'classifier_timeout',
  'classifier_retry_exhausted',
  'classifier_invalid_result',
  'classifier_non_retryable_failure',
  'ocr_unavailable',
  'ocr_timeout',
  'ocr_retry_exhausted',
  'ocr_invalid_result',
  'ocr_non_retryable_failure',
] as const;
export type MediaModerationFailureCode =
  (typeof MEDIA_MODERATION_FAILURE_CODES)[number];

export const MEDIA_MODERATION_DECISIONS = [
  'allow',
  'review_required',
  'reject',
] as const;
export type MediaModerationDecision =
  (typeof MEDIA_MODERATION_DECISIONS)[number];

export const mediaModerationCategorySignalSchema = z
  .object({
    category: z.enum(MEDIA_MODERATION_CATEGORIES),
    confidence: z.enum(MODERATION_CONFIDENCE_BANDS),
    severity: z.enum(MODERATION_SEVERITY_BANDS),
  })
  .strict();
export type MediaModerationCategorySignal = z.infer<
  typeof mediaModerationCategorySignalSchema
>;

const uniqueEnumArray = <T extends readonly [string, ...string[]]>(values: T) =>
  z.array(z.enum(values)).superRefine((items, context) => {
    const seen = new Set<string>();
    for (const [index, item] of items.entries()) {
      if (seen.has(item)) {
        context.addIssue({
          code: 'custom',
          path: [index],
          message: 'Duplicate moderation context',
        });
      }
      seen.add(item);
    }
  });

export const mediaClassifierOutputSchema = z
  .object({
    schemaVersion: z.literal(MEDIA_MODERATION_SCHEMA_VERSION),
    parserVersion: z.literal(MEDIA_CLASSIFIER_PARSER_VERSION),
    policyVersion: z.literal(MEDIA_MODERATION_POLICY_VERSION),
    categories: z
      .array(mediaModerationCategorySignalSchema)
      .max(MEDIA_MODERATION_CATEGORIES.length)
      .superRefine((items, context) => {
        const seen = new Set<MediaModerationCategory>();
        for (const [index, item] of items.entries()) {
          if (seen.has(item.category)) {
            context.addIssue({
              code: 'custom',
              path: [index, 'category'],
              message: 'Duplicate media moderation category',
            });
          }
          seen.add(item.category);
        }
      }),
    fitnessContexts: uniqueEnumArray(MEDIA_FITNESS_CONTEXTS).max(
      MEDIA_FITNESS_CONTEXTS.length,
    ),
    riskContexts: uniqueEnumArray(MEDIA_RISK_CONTEXTS).max(
      MEDIA_RISK_CONTEXTS.length,
    ),
  })
  .strict();
export type MediaClassifierOutput = z.infer<typeof mediaClassifierOutputSchema>;

export const mediaOcrOutputSchema = z
  .object({
    schemaVersion: z.literal(MEDIA_MODERATION_SCHEMA_VERSION),
    parserVersion: z.literal(MEDIA_OCR_PARSER_VERSION),
    text: z.string().max(5000),
  })
  .strict();
export type MediaOcrOutput = z.infer<typeof mediaOcrOutputSchema>;

export type MediaProviderFailureStatus =
  'unavailable' | 'timeout' | 'retryable_failure' | 'failed';

export type MediaClassifierInput = {
  schemaVersion: typeof MEDIA_MODERATION_SCHEMA_VERSION;
  parserVersion: typeof MEDIA_CLASSIFIER_PARSER_VERSION;
  policyVersion: typeof MEDIA_MODERATION_POLICY_VERSION;
  assetType: (typeof SOCIAL_MEDIA_ASSET_TYPES)[number];
  image: Buffer;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  attempt: number;
};

export type MediaOcrInput = {
  schemaVersion: typeof MEDIA_MODERATION_SCHEMA_VERSION;
  parserVersion: typeof MEDIA_OCR_PARSER_VERSION;
  image: Buffer;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  attempt: number;
};

export type MediaClassifierProviderResult =
  | {
      status: 'completed';
      provider: string;
      model: string;
      latencyMs: number;
      output: unknown;
    }
  | {
      status: MediaProviderFailureStatus;
      failureCode: MediaModerationFailureCode;
      retryable: boolean;
      latencyMs: number;
      provider?: string;
      model?: string;
    };

export type MediaOcrProviderResult = MediaClassifierProviderResult;

export type MediaModerationPolicyInput = {
  classifier: MediaClassifierOutput;
  ocrOutcome: ContentModerationOutcome;
};

export type MediaModerationPolicyResult = {
  decision: MediaModerationDecision;
  reasonCodes: MediaModerationReasonCode[];
};
