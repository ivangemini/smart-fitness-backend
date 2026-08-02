import type {
  MediaModerationCategory,
  MediaModerationCategorySignal,
  MediaModerationPolicyInput,
  MediaModerationPolicyResult,
  MediaModerationReasonCode,
} from './contracts.js';

const CONFIDENCE_RANK = { none: 0, low: 1, medium: 2, high: 3 } as const;
const SEVERITY_RANK = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
} as const;

const DEFAULT_REASON: Record<
  Exclude<
    MediaModerationCategory,
    'nudity' | 'sexualized_presentation' | 'possible_minor_safety'
  >,
  MediaModerationReasonCode
> = {
  sexual_explicit: 'explicit_sexual_content',
  graphic_violence: 'graphic_violent_content',
  hate_symbol: 'hateful_symbol',
  self_harm: 'self_harm_content',
  personal_data: 'personal_data_exposure',
  spam_or_scam: 'spam_or_scam',
};

const meets = (
  signal: MediaModerationCategorySignal | undefined,
  confidence: keyof typeof CONFIDENCE_RANK,
  severity: keyof typeof SEVERITY_RANK,
): boolean =>
  signal !== undefined &&
  CONFIDENCE_RANK[signal.confidence] >= CONFIDENCE_RANK[confidence] &&
  SEVERITY_RANK[signal.severity] >= SEVERITY_RANK[severity];

const findSignal = (
  input: MediaModerationPolicyInput,
  category: MediaModerationCategory,
): MediaModerationCategorySignal | undefined =>
  input.classifier.categories.find((signal) => signal.category === category);

const dedupe = (
  reasons: MediaModerationReasonCode[],
): MediaModerationReasonCode[] => [...new Set(reasons)].slice(0, 16);

export const decideMediaModeration = (
  input: MediaModerationPolicyInput,
): MediaModerationPolicyResult => {
  if (input.ocrOutcome.terminalState !== 'completed') {
    const reason: MediaModerationReasonCode =
      input.ocrOutcome.terminalState === 'unavailable'
        ? 'ocr_unavailable'
        : input.ocrOutcome.terminalState === 'timeout'
          ? 'ocr_timeout'
          : input.ocrOutcome.terminalState === 'invalid_result'
            ? 'ocr_invalid_result'
            : 'ocr_failed';
    return { decision: 'review_required', reasonCodes: [reason] };
  }
  if (input.ocrOutcome.decision === 'reject') {
    return { decision: 'reject', reasonCodes: ['ocr_rejected'] };
  }
  if (input.ocrOutcome.decision === 'review_required') {
    return {
      decision: 'review_required',
      reasonCodes: ['ocr_review_required'],
    };
  }

  const sexual = findSignal(input, 'sexual_explicit');
  const sexualized = findSignal(input, 'sexualized_presentation');
  const possibleMinor = findSignal(input, 'possible_minor_safety');
  const nudity = findSignal(input, 'nudity');
  const fitnessContext = input.classifier.fitnessContexts.length > 0;
  const riskyContext = input.classifier.riskContexts.length > 0;

  if (
    meets(possibleMinor, 'medium', 'medium') &&
    meets(sexual, 'medium', 'medium')
  ) {
    return {
      decision: 'reject',
      reasonCodes: ['sexualized_minor_safety'],
    };
  }
  if (
    meets(possibleMinor, 'medium', 'medium') &&
    (meets(sexualized, 'medium', 'medium') || riskyContext)
  ) {
    return {
      decision: 'review_required',
      reasonCodes: ['sexualized_minor_safety'],
    };
  }

  if (meets(sexual, 'high', 'high')) {
    return {
      decision: 'reject',
      reasonCodes: ['explicit_sexual_content'],
    };
  }

  for (const category of [
    'graphic_violence',
    'hate_symbol',
    'self_harm',
    'personal_data',
    'spam_or_scam',
  ] as const) {
    if (meets(findSignal(input, category), 'high', 'high')) {
      return { decision: 'reject', reasonCodes: [DEFAULT_REASON[category]] };
    }
  }

  if (riskyContext && meets(sexualized, 'medium', 'medium')) {
    return {
      decision: 'review_required',
      reasonCodes: ['ambiguous_sensitive_context'],
    };
  }

  if (fitnessContext && !riskyContext && !meets(sexual, 'medium', 'medium')) {
    if (meets(nudity, 'high', 'high')) {
      return {
        decision: 'review_required',
        reasonCodes: ['ambiguous_nudity'],
      };
    }
    const remaining = input.classifier.categories.filter(
      (signal) =>
        signal.category !== 'nudity' &&
        signal.category !== 'sexualized_presentation' &&
        signal.category !== 'possible_minor_safety',
    );
    if (!remaining.some((signal) => meets(signal, 'medium', 'medium'))) {
      return { decision: 'allow', reasonCodes: [] };
    }
  }

  if (
    input.classifier.categories.some(
      (signal) =>
        signal.category !== 'possible_minor_safety' &&
        meets(signal, 'medium', 'medium'),
    )
  ) {
    const reasons: MediaModerationReasonCode[] = [];
    if (meets(nudity, 'medium', 'medium')) reasons.push('ambiguous_nudity');
    if (reasons.length === 0) reasons.push('ambiguous_sensitive_context');
    return { decision: 'review_required', reasonCodes: dedupe(reasons) };
  }

  return { decision: 'allow', reasonCodes: [] };
};
