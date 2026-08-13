import { describe, expect, it } from 'vitest';

import {
  compareConfirmedLabPanels,
  type LabPanelResultSnapshot,
} from './panel-comparison.js';

const result = (
  markerId: string,
  semanticState: LabPanelResultSnapshot['semanticState'],
  value: number,
  unit = 'mmol/L',
): LabPanelResultSnapshot => ({
  markerId,
  semanticState,
  value,
  unit,
  referenceLow: 1,
  referenceHigh: 10,
  referenceUnit: unit,
  collectedAt: new Date('2026-08-01T12:00:00.000Z'),
});

describe('confirmed Lab panel comparison', () => {
  it('describes movement in classification severity without interpreting health outcome', () => {
    const comparison = compareConfirmedLabPanels({
      previous: [
        result('a', 'out_of_range', 14),
        result('b', 'in_range', 5),
        result('c', 'borderline', 10.5),
      ],
      current: [
        result('a', 'borderline', 10.3),
        result('b', 'out_of_range', 13),
        result('c', 'borderline', 10.4),
      ],
    });

    expect(
      comparison.map(({ markerId, state }) => ({ markerId, state })),
    ).toEqual([
      { markerId: 'a', state: 'classification_improved' },
      { markerId: 'b', state: 'classification_worsened' },
      { markerId: 'c', state: 'stable' },
    ]);
  });

  it('marks new and non-comparable markers explicitly', () => {
    const changedReference = result('reference_changed', 'in_range', 5);
    changedReference.referenceHigh = 12;
    const comparison = compareConfirmedLabPanels({
      previous: [
        result('unit_changed', 'in_range', 5, 'mg/dL'),
        result('unknown', 'unknown', 5),
        result('reference_changed', 'out_of_range', 11),
      ],
      current: [
        result('new_marker', 'in_range', 4),
        result('unit_changed', 'in_range', 5, 'mmol/L'),
        result('unknown', 'in_range', 5),
        changedReference,
      ],
    });

    expect(
      comparison.map(({ markerId, state }) => ({ markerId, state })),
    ).toEqual([
      { markerId: 'new_marker', state: 'new' },
      { markerId: 'reference_changed', state: 'not_comparable' },
      { markerId: 'unit_changed', state: 'not_comparable' },
      { markerId: 'unknown', state: 'not_comparable' },
    ]);
  });

  it('only emits markers present in the current panel', () => {
    const comparison = compareConfirmedLabPanels({
      previous: [result('old_only', 'out_of_range', 14)],
      current: [result('current', 'in_range', 5)],
    });

    expect(comparison).toHaveLength(1);
    expect(comparison[0]?.markerId).toBe('current');
  });
});
