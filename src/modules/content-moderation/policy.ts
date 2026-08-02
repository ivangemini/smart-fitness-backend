import type {
  ModerationCategory,
  ModerationCategorySignal,
  ModerationDecision,
  ModerationReasonCode,
} from './contracts.js';
import type { PreprocessingSignal } from './preprocessing.js';

export const CONTENT_MODERATION_POLICY_THRESHOLDS = {
  version: 'social-text-v1',
  rejectConfidence: 'high',
  reviewConfidence: 'medium',
  rejectSeverity: 'high',
  reviewSeverity: 'medium',
} as const;

const CONFIDENCE_RANK = { none: 0, low: 1, medium: 2, high: 3 } as const;
const SEVERITY_RANK = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
} as const;

const DEFAULT_REASON_BY_CATEGORY: Record<
  ModerationCategory,
  ModerationReasonCode
> = {
  sexual_explicit: 'explicit_sexual_content',
  nudity: 'ambiguous_sensitive_context',
  possible_minor_safety: 'possible_minor_sexual_safety',
  graphic_violence: 'graphic_violent_content',
  hate: 'hateful_or_dehumanizing_content',
  harassment: 'targeted_harassment',
  self_harm: 'self_harm_encouragement',
  personal_data: 'personal_data_exposure',
  spam_or_scam: 'scam_or_impersonation',
  dangerous_fitness_or_medical_content: 'dangerous_medical_instruction',
};

const REJECT_CATEGORIES = new Set<ModerationCategory>([
  'sexual_explicit',
  'graphic_violence',
  'hate',
  'self_harm',
  'personal_data',
  'spam_or_scam',
]);

const mergeReasons = (
  preprocessing: PreprocessingSignal[],
  providerSignals: ModerationCategorySignal[],
): ModerationReasonCode[] => {
  const reasons = new Set<ModerationReasonCode>();
  for (const signal of preprocessing) reasons.add(signal.reasonCode);
  for (const signal of providerSignals) {
    if (signal.reasonCodes.length === 0) {
      reasons.add(DEFAULT_REASON_BY_CATEGORY[signal.category]);
    } else {
      for (const reason of signal.reasonCodes) reasons.add(reason);
    }
  }
  return [...reasons].slice(0, 16);
};

const meets = (
  signal: ModerationCategorySignal,
  confidence: keyof typeof CONFIDENCE_RANK,
  severity: keyof typeof SEVERITY_RANK,
): boolean =>
  CONFIDENCE_RANK[signal.confidence] >= CONFIDENCE_RANK[confidence] &&
  SEVERITY_RANK[signal.severity] >= SEVERITY_RANK[severity];

export type ModerationPolicyInput = {
  preprocessingSignals: PreprocessingSignal[];
  providerSignals: ModerationCategorySignal[];
};

export type ModerationPolicyResult = {
  decision: ModerationDecision;
  reasonCodes: ModerationReasonCode[];
};

export const decideTextModeration = (
  input: ModerationPolicyInput,
): ModerationPolicyResult => {
  const reasons = mergeReasons(
    input.preprocessingSignals,
    input.providerSignals,
  );

  if (
    input.preprocessingSignals.some((signal) => signal.strength === 'reject')
  ) {
    return { decision: 'reject', reasonCodes: reasons };
  }

  const sexual = input.providerSignals.find(
    (signal) => signal.category === 'sexual_explicit',
  );
  const possibleMinor = input.providerSignals.find(
    (signal) => signal.category === 'possible_minor_safety',
  );
  if (
    sexual &&
    possibleMinor &&
    meets(sexual, 'medium', 'medium') &&
    meets(possibleMinor, 'medium', 'medium')
  ) {
    return {
      decision: 'reject',
      reasonCodes: [
        ...new Set<ModerationReasonCode>([
          ...reasons,
          'possible_minor_sexual_safety',
        ]),
      ],
    };
  }

  for (const signal of input.providerSignals) {
    if (
      REJECT_CATEGORIES.has(signal.category) &&
      meets(signal, 'high', 'high')
    ) {
      return { decision: 'reject', reasonCodes: reasons };
    }
    if (
      signal.category === 'dangerous_fitness_or_medical_content' &&
      meets(signal, 'high', 'critical')
    ) {
      return { decision: 'reject', reasonCodes: reasons };
    }
  }

  if (
    input.preprocessingSignals.some((signal) => signal.strength === 'review')
  ) {
    return { decision: 'review_required', reasonCodes: reasons };
  }

  if (
    input.providerSignals.some((signal) => meets(signal, 'medium', 'medium'))
  ) {
    return { decision: 'review_required', reasonCodes: reasons };
  }

  return { decision: 'allow', reasonCodes: [] };
};
