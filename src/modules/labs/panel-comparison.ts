import type { LabResultSemanticState } from './contracts.js';

export type LabPanelComparisonState =
  | 'new'
  | 'stable'
  | 'classification_improved'
  | 'classification_worsened'
  | 'not_comparable';

export type LabPanelResultSnapshot = {
  markerId: string;
  value: number;
  unit: string;
  semanticState: LabResultSemanticState;
  referenceLow: number | null;
  referenceHigh: number | null;
  referenceUnit: string | null;
  collectedAt: Date;
};

export type LabPanelComparisonItem = {
  markerId: string;
  state: LabPanelComparisonState;
  previous: LabPanelResultSnapshot | null;
  current: LabPanelResultSnapshot;
};

const CLASSIFICATION_SEVERITY: Readonly<
  Partial<Record<LabResultSemanticState, number>>
> = {
  in_range: 0,
  borderline: 1,
  out_of_range: 2,
  significantly_out_of_range: 3,
};

const hasSameReferenceContext = (
  previous: LabPanelResultSnapshot,
  current: LabPanelResultSnapshot,
): boolean =>
  previous.referenceLow === current.referenceLow &&
  previous.referenceHigh === current.referenceHigh &&
  previous.referenceUnit === current.referenceUnit;

const classifyMovement = (
  previous: LabPanelResultSnapshot,
  current: LabPanelResultSnapshot,
): LabPanelComparisonState => {
  if (
    previous.unit !== current.unit ||
    !hasSameReferenceContext(previous, current)
  ) {
    return 'not_comparable';
  }
  const previousSeverity = CLASSIFICATION_SEVERITY[previous.semanticState];
  const currentSeverity = CLASSIFICATION_SEVERITY[current.semanticState];
  if (previousSeverity === undefined || currentSeverity === undefined) {
    return 'not_comparable';
  }
  if (previousSeverity === currentSeverity) return 'stable';
  return currentSeverity < previousSeverity
    ? 'classification_improved'
    : 'classification_worsened';
};

export const compareConfirmedLabPanels = (input: {
  previous: readonly LabPanelResultSnapshot[];
  current: readonly LabPanelResultSnapshot[];
}): LabPanelComparisonItem[] => {
  const previousByMarker = new Map(
    input.previous.map((result) => [result.markerId, result]),
  );

  return [...input.current]
    .sort((left, right) => left.markerId.localeCompare(right.markerId))
    .map((current) => {
      const previous = previousByMarker.get(current.markerId) ?? null;
      return {
        markerId: current.markerId,
        state: previous ? classifyMovement(previous, current) : 'new',
        previous,
        current,
      };
    });
};
