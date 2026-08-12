import { z } from 'zod';

export const CONTENT_MODERATION_SCHEMA_VERSION = 1 as const;
export const CONTENT_MODERATION_POLICY_VERSION = 'social-text-v1' as const;

export const MODERATION_CATEGORIES = [
  'sexual_explicit',
  'nudity',
  'possible_minor_safety',
  'graphic_violence',
  'hate',
  'harassment',
  'self_harm',
  'personal_data',
  'spam_or_scam',
  'dangerous_fitness_or_medical_content',
] as const;
export type ModerationCategory = (typeof MODERATION_CATEGORIES)[number];

export const MODERATION_DECISIONS = [
  'allow',
  'review_required',
  'reject',
] as const;
export type ModerationDecision = (typeof MODERATION_DECISIONS)[number];

export const MODERATION_CONFIDENCE_BANDS = [
  'none',
  'low',
  'medium',
  'high',
] as const;
export type ModerationConfidenceBand =
  (typeof MODERATION_CONFIDENCE_BANDS)[number];

export const MODERATION_SEVERITY_BANDS = [
  'none',
  'low',
  'medium',
  'high',
  'critical',
] as const;
export type ModerationSeverityBand = (typeof MODERATION_SEVERITY_BANDS)[number];

export const MODERATION_REASON_CODES = [
  'prohibited_username',
  'excessive_links',
  'obvious_spam_pattern',
  'excessive_repetition',
  'explicit_sexual_content',
  'sexual_solicitation',
  'possible_minor_sexual_safety',
  'graphic_violent_content',
  'hateful_or_dehumanizing_content',
  'targeted_harassment',
  'self_harm_encouragement',
  'personal_data_exposure',
  'scam_or_impersonation',
  'dangerous_medical_instruction',
  'dangerous_fitness_instruction',
  'ambiguous_sensitive_context',
] as const;
export type ModerationReasonCode = (typeof MODERATION_REASON_CODES)[number];

export const MODERATION_FAILURE_CODES = [
  'provider_unavailable',
  'provider_timeout',
  'provider_retry_exhausted',
  'provider_invalid_result',
  'provider_non_retryable_failure',
] as const;
export type ModerationFailureCode = (typeof MODERATION_FAILURE_CODES)[number];

export const MODERATION_TERMINAL_STATES = [
  'completed',
  'unavailable',
  'timeout',
  'retryable_failure',
  'invalid_result',
  'failed',
] as const;
export type ModerationTerminalState =
  (typeof MODERATION_TERMINAL_STATES)[number];

export const TEXT_MODERATION_SURFACES = [
  'workout_caption',
  'workout_comment',
  'story_caption',
  'story_overlay_text',
  'story_reply',
  'profile_username',
  'profile_display_name',
  'profile_bio',
  'media_ocr',
] as const;
export type TextModerationSurface = (typeof TEXT_MODERATION_SURFACES)[number];

export const moderationCategorySignalSchema = z
  .object({
    category: z.enum(MODERATION_CATEGORIES),
    confidence: z.enum(MODERATION_CONFIDENCE_BANDS),
    severity: z.enum(MODERATION_SEVERITY_BANDS),
    reasonCodes: z.array(z.enum(MODERATION_REASON_CODES)).max(8),
  })
  .strict();
export type ModerationCategorySignal = z.infer<
  typeof moderationCategorySignalSchema
>;

export const textModerationProviderOutputSchema = z
  .object({
    schemaVersion: z.literal(CONTENT_MODERATION_SCHEMA_VERSION),
    policyVersion: z.literal(CONTENT_MODERATION_POLICY_VERSION),
    categories: z
      .array(moderationCategorySignalSchema)
      .max(MODERATION_CATEGORIES.length)
      .superRefine((items, context) => {
        const seen = new Set<ModerationCategory>();
        for (const [index, item] of items.entries()) {
          if (seen.has(item.category)) {
            context.addIssue({
              code: 'custom',
              path: [index, 'category'],
              message: 'Duplicate moderation category',
            });
          }
          seen.add(item.category);
        }
      }),
  })
  .strict();
export type TextModerationProviderOutput = z.infer<
  typeof textModerationProviderOutputSchema
>;

export type TextModerationInput = {
  schemaVersion: typeof CONTENT_MODERATION_SCHEMA_VERSION;
  policyVersion: typeof CONTENT_MODERATION_POLICY_VERSION;
  surface: TextModerationSurface;
  normalizedText: string;
  analysisText: string;
  attempt: number;
};

export type TextModerationProviderResult =
  | {
      status: 'completed';
      provider: string;
      model: string;
      latencyMs: number;
      output: unknown;
    }
  | {
      status: 'unavailable' | 'timeout' | 'retryable_failure' | 'failed';
      failureCode: ModerationFailureCode;
      retryable: boolean;
      latencyMs: number;
      provider?: string;
      model?: string;
    };

export type ContentModerationOutcome = {
  schemaVersion: typeof CONTENT_MODERATION_SCHEMA_VERSION;
  policyVersion: typeof CONTENT_MODERATION_POLICY_VERSION;
  decision: ModerationDecision;
  reasonCodes: ModerationReasonCode[];
  contentHash: string;
  terminalState: ModerationTerminalState;
  failureCode: ModerationFailureCode | null;
  attempts: number;
  retryable: boolean;
};
