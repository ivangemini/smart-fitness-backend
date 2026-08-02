import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import {
  ContentModerationError,
  type ContentModerationOrchestratorOptions,
  type ContentModerationProvider,
} from '../../modules/content-moderation/index.js';

export const buildContentModerationOptions = (
  config: Partial<AppConfig>,
  provider?: ContentModerationProvider,
): ContentModerationOrchestratorOptions => ({
  enforcementEnabled:
    config.SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED ?? false,
  maxAttempts: config.SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS ?? 2,
  ...(provider ? { provider } : {}),
});

export const mapContentModerationError = (error: unknown): AppError | null => {
  if (!(error instanceof ContentModerationError)) return null;

  switch (error.code) {
    case 'SOCIAL_CONTENT_MODERATION_REJECTED':
      return new AppError(422, error.code, 'Content could not be published');
    case 'SOCIAL_CONTENT_MODERATION_REVIEW_REQUIRED':
      return new AppError(409, error.code, 'Content requires review');
    case 'SOCIAL_CONTENT_MODERATION_UNAVAILABLE':
      return new AppError(503, error.code, 'Content moderation is unavailable');
    case 'SOCIAL_CONTENT_MODERATION_TIMEOUT':
      return new AppError(504, error.code, 'Content moderation timed out');
    case 'SOCIAL_CONTENT_MODERATION_RETRYABLE_FAILURE':
      return new AppError(
        503,
        error.code,
        'Content moderation should be retried',
      );
    case 'SOCIAL_CONTENT_MODERATION_INVALID_RESULT':
    case 'SOCIAL_CONTENT_MODERATION_STALE_RESULT':
      return new AppError(
        503,
        'SOCIAL_CONTENT_MODERATION_INVALID_RESULT',
        'Content moderation returned an invalid result',
      );
    case 'SOCIAL_CONTENT_MODERATION_IDEMPOTENCY_KEY_REUSE':
      return new AppError(
        409,
        'SOCIAL_CONTENT_MODERATION_INVALID_RESULT',
        'Content submission could not be verified',
      );
  }
};
