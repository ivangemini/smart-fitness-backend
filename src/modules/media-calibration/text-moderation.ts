import {
  CONTENT_MODERATION_POLICY_VERSION,
  CONTENT_MODERATION_SCHEMA_VERSION,
  textModerationProviderOutputSchema,
  type ContentModerationOutcome,
  type ModerationFailureCode,
  type ModerationTerminalState,
} from '../content-moderation/contracts.js';
import { decideTextModeration } from '../content-moderation/policy.js';
import { preprocessModerationText } from '../content-moderation/preprocessing.js';
import type { ContentModerationProvider } from '../content-moderation/provider.js';

export type MediaCalibrationTextModerationOptions = {
  enforcementEnabled: boolean;
  maxAttempts: number;
  provider?: ContentModerationProvider;
};

const boundedAttempts = (value: number): number =>
  Number.isFinite(value) ? Math.min(3, Math.max(1, Math.trunc(value))) : 1;

const completedOutcome = (input: {
  contentHash: string;
  decision: ContentModerationOutcome['decision'];
  reasonCodes: ContentModerationOutcome['reasonCodes'];
  attempts: number;
}): ContentModerationOutcome => ({
  schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
  policyVersion: CONTENT_MODERATION_POLICY_VERSION,
  decision: input.decision,
  reasonCodes: input.reasonCodes,
  contentHash: input.contentHash,
  terminalState: 'completed',
  failureCode: null,
  attempts: input.attempts,
  retryable: false,
});

const failedOutcome = (input: {
  contentHash: string;
  reasonCodes: ContentModerationOutcome['reasonCodes'];
  attempts: number;
  terminalState: ModerationTerminalState;
  failureCode: ModerationFailureCode;
}): ContentModerationOutcome => ({
  schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
  policyVersion: CONTENT_MODERATION_POLICY_VERSION,
  decision: 'review_required',
  reasonCodes: input.reasonCodes,
  contentHash: input.contentHash,
  terminalState: input.terminalState,
  failureCode: input.failureCode,
  attempts: input.attempts,
  retryable:
    input.terminalState === 'unavailable' ||
    input.terminalState === 'timeout' ||
    input.terminalState === 'retryable_failure',
});

const terminalStateForStatus = (
  status: 'unavailable' | 'timeout' | 'retryable_failure' | 'failed',
): ModerationTerminalState => {
  switch (status) {
    case 'unavailable':
      return 'unavailable';
    case 'timeout':
      return 'timeout';
    case 'retryable_failure':
      return 'retryable_failure';
    case 'failed':
      return 'failed';
  }
};

export const moderateCalibrationOcrText = async (
  text: string,
  options: MediaCalibrationTextModerationOptions,
): Promise<ContentModerationOutcome> => {
  const preprocessed = preprocessModerationText('media_ocr', text);
  const deterministic = decideTextModeration({
    preprocessingSignals: preprocessed.signals,
    providerSignals: [],
  });

  if (!options.enforcementEnabled) {
    return completedOutcome({
      contentHash: preprocessed.contentHash,
      decision: deterministic.decision,
      reasonCodes: deterministic.reasonCodes,
      attempts: 0,
    });
  }

  if (deterministic.decision === 'reject' || !preprocessed.normalizedText) {
    return completedOutcome({
      contentHash: preprocessed.contentHash,
      decision: deterministic.decision,
      reasonCodes: deterministic.reasonCodes,
      attempts: 0,
    });
  }

  if (!options.provider) {
    return failedOutcome({
      contentHash: preprocessed.contentHash,
      reasonCodes: deterministic.reasonCodes,
      attempts: 0,
      terminalState: 'unavailable',
      failureCode: 'provider_unavailable',
    });
  }

  const maxAttempts = boundedAttempts(options.maxAttempts);
  let attempts = 0;
  let lastFailure: ModerationFailureCode = 'provider_retry_exhausted';
  let lastTerminal: ModerationTerminalState = 'retryable_failure';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    attempts = attempt;
    const result = await options.provider.moderateText({
      schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
      policyVersion: CONTENT_MODERATION_POLICY_VERSION,
      surface: 'media_ocr',
      normalizedText: preprocessed.normalizedText,
      analysisText: preprocessed.analysisText,
      attempt,
    });

    if (result.status === 'completed') {
      const parsed = textModerationProviderOutputSchema.safeParse(
        result.output,
      );
      if (parsed.success) {
        const policy = decideTextModeration({
          preprocessingSignals: preprocessed.signals,
          providerSignals: parsed.data.categories,
        });
        return completedOutcome({
          contentHash: preprocessed.contentHash,
          decision: policy.decision,
          reasonCodes: policy.reasonCodes,
          attempts,
        });
      }
      lastFailure = 'provider_invalid_result';
      lastTerminal = 'invalid_result';
      continue;
    }

    lastFailure = result.failureCode;
    lastTerminal = terminalStateForStatus(result.status);
    if (!result.retryable || result.status === 'unavailable') break;
  }

  return failedOutcome({
    contentHash: preprocessed.contentHash,
    reasonCodes: deterministic.reasonCodes,
    attempts,
    terminalState: lastTerminal,
    failureCode: lastFailure,
  });
};
