import type { LabInterpretationContext } from './interpretation-context.js';
import type { LabPanelComparisonState } from './panel-comparison.js';

export const LAB_CHANGED_SINCE_LAST_VERSION = 1 as const;

export type LabChangedSinceLastCode =
  | 'new_marker'
  | 'classification_toward_reference'
  | 'classification_away_from_reference'
  | 'classification_stable'
  | 'not_comparable';

export type LabChangedSinceLastItem = {
  markerId: string;
  code: LabChangedSinceLastCode;
};

export type LabChangedSinceLastSummary = {
  version: typeof LAB_CHANGED_SINCE_LAST_VERSION;
  baseline: 'none' | 'previous_confirmed_panel';
  previousCollectedAt: string | null;
  currentCollectedAt: string;
  items: LabChangedSinceLastItem[];
  guardrails: {
    describesHealthOutcome: false;
    impliesCausality: false;
    treatmentAdviceIncluded: false;
  };
};

const toCode = (state: LabPanelComparisonState): LabChangedSinceLastCode => {
  switch (state) {
    case 'new':
      return 'new_marker';
    case 'classification_improved':
      return 'classification_toward_reference';
    case 'classification_worsened':
      return 'classification_away_from_reference';
    case 'stable':
      return 'classification_stable';
    case 'not_comparable':
      return 'not_comparable';
  }
};

export const buildLabChangedSinceLastSummary = (
  context: LabInterpretationContext,
): LabChangedSinceLastSummary => ({
  version: LAB_CHANGED_SINCE_LAST_VERSION,
  baseline: context.previous ? 'previous_confirmed_panel' : 'none',
  previousCollectedAt: context.previous?.collectedAt ?? null,
  currentCollectedAt: context.current.collectedAt,
  items: context.comparison
    .map((item) => ({ markerId: item.markerId, code: toCode(item.state) }))
    .sort((left, right) => left.markerId.localeCompare(right.markerId)),
  guardrails: {
    describesHealthOutcome: false,
    impliesCausality: false,
    treatmentAdviceIncluded: false,
  },
});
