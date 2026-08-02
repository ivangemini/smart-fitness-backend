import type { Database } from '../../db/client.js';
import { SocialContentModerationRunRepository } from '../../repositories/social-content-moderation-run-repository.js';
import type { SocialContentModerationRunRow } from '../../schema/social-content-moderation-runs.js';
import {
  CONTENT_MODERATION_POLICY_VERSION,
  CONTENT_MODERATION_SCHEMA_VERSION,
  textModerationProviderOutputSchema,
  type ContentModerationOutcome,
  type ModerationCategorySignal,
  type ModerationFailureCode,
  type ModerationReasonCode,
  type ModerationTerminalState,
  type TextModerationSurface,
} from './contracts.js';
import { decideTextModeration } from './policy.js';
import { preprocessModerationText } from './preprocessing.js';
import type { ContentModerationProvider } from './provider.js';

export type ContentModerationPublicErrorCode =
  | 'SOCIAL_CONTENT_MODERATION_REJECTED'
  | 'SOCIAL_CONTENT_MODERATION_REVIEW_REQUIRED'
  | 'SOCIAL_CONTENT_MODERATION_UNAVAILABLE'
  | 'SOCIAL_CONTENT_MODERATION_TIMEOUT'
  | 'SOCIAL_CONTENT_MODERATION_RETRYABLE_FAILURE'
  | 'SOCIAL_CONTENT_MODERATION_INVALID_RESULT';

export type ContentModerationInternalErrorCode =
  | ContentModerationPublicErrorCode
  | 'SOCIAL_CONTENT_MODERATION_IDEMPOTENCY_KEY_REUSE'
  | 'SOCIAL_CONTENT_MODERATION_STALE_RESULT';

export class ContentModerationError extends Error {
  constructor(
    readonly code: ContentModerationInternalErrorCode,
    readonly retryable = false,
  ) {
    super(code);
    this.name = 'ContentModerationError';
  }
}

export type ModerateTextRequest = {
  userId: string;
  surface: TextModerationSurface;
  submissionKey: string;
  text: string;
};

export type ModeratedText = {
  normalizedText: string;
  outcome: ContentModerationOutcome;
};

export type ContentModerationOrchestratorOptions = {
  enforcementEnabled: boolean;
  maxAttempts: number;
  provider?: ContentModerationProvider;
};

const sanitizeIdentifier = (
  value: string | undefined,
  max: number,
): string | null => {
  const normalized = value?.trim();
  return normalized ? normalized.slice(0, max) : null;
};

const toOutcome = (
  row: SocialContentModerationRunRow,
): ContentModerationOutcome => ({
  schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
  policyVersion: CONTENT_MODERATION_POLICY_VERSION,
  decision: row.decision,
  reasonCodes: row.reasonCodes,
  contentHash: row.contentHash,
  terminalState: row.terminalState,
  failureCode: row.failureCode,
  attempts: row.attempts,
  retryable:
    row.terminalState === 'unavailable' ||
    row.terminalState === 'timeout' ||
    row.terminalState === 'retryable_failure',
});

const mapOutcomeError = (
  outcome: ContentModerationOutcome,
): ContentModerationError | null => {
  if (outcome.terminalState === 'unavailable') {
    return new ContentModerationError(
      'SOCIAL_CONTENT_MODERATION_UNAVAILABLE',
      true,
    );
  }
  if (outcome.terminalState === 'timeout') {
    return new ContentModerationError(
      'SOCIAL_CONTENT_MODERATION_TIMEOUT',
      true,
    );
  }
  if (outcome.terminalState === 'retryable_failure') {
    return new ContentModerationError(
      'SOCIAL_CONTENT_MODERATION_RETRYABLE_FAILURE',
      true,
    );
  }
  if (
    outcome.terminalState === 'invalid_result' ||
    outcome.terminalState === 'failed'
  ) {
    return new ContentModerationError(
      'SOCIAL_CONTENT_MODERATION_INVALID_RESULT',
    );
  }
  if (outcome.decision === 'reject') {
    return new ContentModerationError('SOCIAL_CONTENT_MODERATION_REJECTED');
  }
  if (outcome.decision === 'review_required') {
    return new ContentModerationError(
      'SOCIAL_CONTENT_MODERATION_REVIEW_REQUIRED',
    );
  }
  return null;
};

export const assertModerationAllowed = (
  outcome: ContentModerationOutcome,
): void => {
  const error = mapOutcomeError(outcome);
  if (error) throw error;
};

export const assertModerationHash = (
  surface: TextModerationSurface,
  text: string,
  expectedHash: string,
): void => {
  const actual = preprocessModerationText(surface, text).contentHash;
  if (actual !== expectedHash) {
    throw new ContentModerationError('SOCIAL_CONTENT_MODERATION_STALE_RESULT');
  }
};

export class ContentModerationOrchestrator {
  private readonly repository: SocialContentModerationRunRepository;
  private readonly maxAttempts: number;

  constructor(
    db: Database,
    private readonly options: ContentModerationOrchestratorOptions,
  ) {
    this.repository = new SocialContentModerationRunRepository(db);
    this.maxAttempts = Math.min(3, Math.max(1, options.maxAttempts));
  }

  private async persist(input: {
    request: ModerateTextRequest;
    contentHash: string;
    provider: string | null;
    model: string | null;
    categoryResults: ModerationCategorySignal[];
    decision: ContentModerationOutcome['decision'];
    reasonCodes: ModerationReasonCode[];
    attempts: number;
    latencyMs: number;
    terminalState: ModerationTerminalState;
    failureCode: ModerationFailureCode | null;
  }): Promise<ContentModerationOutcome> {
    const row = await this.repository.createTerminal({
      userId: input.request.userId,
      surface: input.request.surface,
      submissionKey: input.request.submissionKey,
      contentHash: input.contentHash,
      schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
      policyVersion: CONTENT_MODERATION_POLICY_VERSION,
      providerIdentifier: input.provider,
      modelIdentifier: input.model,
      categoryResults: input.categoryResults,
      decision: input.decision,
      reasonCodes: input.reasonCodes,
      attempts: input.attempts,
      latencyMs: Math.min(120_000, Math.max(0, input.latencyMs)),
      terminalState: input.terminalState,
      failureCode: input.failureCode,
    });
    if (row.contentHash !== input.contentHash) {
      throw new ContentModerationError(
        'SOCIAL_CONTENT_MODERATION_IDEMPOTENCY_KEY_REUSE',
      );
    }
    return toOutcome(row);
  }

  async moderateText(request: ModerateTextRequest): Promise<ModeratedText> {
    if (!request.submissionKey.trim() || request.submissionKey.length > 192) {
      throw new ContentModerationError(
        'SOCIAL_CONTENT_MODERATION_IDEMPOTENCY_KEY_REUSE',
      );
    }
    const preprocessed = preprocessModerationText(
      request.surface,
      request.text,
    );

    if (!this.options.enforcementEnabled) {
      return {
        normalizedText: request.text.trim(),
        outcome: {
          schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
          policyVersion: CONTENT_MODERATION_POLICY_VERSION,
          decision: 'allow',
          reasonCodes: [],
          contentHash: preprocessed.contentHash,
          terminalState: 'completed',
          failureCode: null,
          attempts: 0,
          retryable: false,
        },
      };
    }

    const existing = await this.repository.getBySubmission(
      request.userId,
      request.surface,
      request.submissionKey,
    );
    if (existing) {
      if (existing.contentHash !== preprocessed.contentHash) {
        throw new ContentModerationError(
          'SOCIAL_CONTENT_MODERATION_IDEMPOTENCY_KEY_REUSE',
        );
      }
      return {
        normalizedText: preprocessed.normalizedText,
        outcome: toOutcome(existing),
      };
    }

    const deterministic = decideTextModeration({
      preprocessingSignals: preprocessed.signals,
      providerSignals: [],
    });
    if (deterministic.decision === 'reject' || !preprocessed.normalizedText) {
      const outcome = await this.persist({
        request,
        contentHash: preprocessed.contentHash,
        provider: null,
        model: null,
        categoryResults: [],
        decision: deterministic.decision,
        reasonCodes: deterministic.reasonCodes,
        attempts: 0,
        latencyMs: 0,
        terminalState: 'completed',
        failureCode: null,
      });
      return { normalizedText: preprocessed.normalizedText, outcome };
    }

    if (!this.options.provider) {
      const outcome = await this.persist({
        request,
        contentHash: preprocessed.contentHash,
        provider: null,
        model: null,
        categoryResults: [],
        decision: 'review_required',
        reasonCodes: deterministic.reasonCodes,
        attempts: 0,
        latencyMs: 0,
        terminalState: 'unavailable',
        failureCode: 'provider_unavailable',
      });
      return { normalizedText: preprocessed.normalizedText, outcome };
    }

    let totalLatencyMs = 0;
    let attempts = 0;
    let lastProvider: string | null = null;
    let lastModel: string | null = null;
    let lastFailure: ModerationFailureCode = 'provider_retry_exhausted';
    let lastTerminal: ModerationTerminalState = 'retryable_failure';

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      attempts = attempt;
      const result = await this.options.provider.moderateText({
        schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
        policyVersion: CONTENT_MODERATION_POLICY_VERSION,
        surface: request.surface,
        normalizedText: preprocessed.normalizedText,
        analysisText: preprocessed.analysisText,
        attempt,
      });
      totalLatencyMs += result.latencyMs;
      lastProvider = sanitizeIdentifier(result.provider, 80);
      lastModel = sanitizeIdentifier(result.model, 160);

      if (result.status === 'completed') {
        const parsed = textModerationProviderOutputSchema.safeParse(
          result.output,
        );
        if (parsed.success) {
          const policy = decideTextModeration({
            preprocessingSignals: preprocessed.signals,
            providerSignals: parsed.data.categories,
          });
          const outcome = await this.persist({
            request,
            contentHash: preprocessed.contentHash,
            provider: lastProvider,
            model: lastModel,
            categoryResults: parsed.data.categories,
            decision: policy.decision,
            reasonCodes: policy.reasonCodes,
            attempts,
            latencyMs: totalLatencyMs,
            terminalState: 'completed',
            failureCode: null,
          });
          return { normalizedText: preprocessed.normalizedText, outcome };
        }
        lastFailure = 'provider_invalid_result';
        lastTerminal = 'invalid_result';
        continue;
      }

      lastFailure = result.failureCode;
      lastTerminal =
        result.status === 'unavailable'
          ? 'unavailable'
          : result.status === 'timeout'
            ? 'timeout'
            : result.status === 'failed'
              ? 'failed'
              : 'retryable_failure';
      if (!result.retryable || result.status === 'unavailable') break;
    }

    const outcome = await this.persist({
      request,
      contentHash: preprocessed.contentHash,
      provider: lastProvider,
      model: lastModel,
      categoryResults: [],
      decision: 'review_required',
      reasonCodes: deterministic.reasonCodes,
      attempts,
      latencyMs: totalLatencyMs,
      terminalState: lastTerminal,
      failureCode: lastFailure,
    });
    return { normalizedText: preprocessed.normalizedText, outcome };
  }
}
