import { describe, expect, it } from 'vitest';

import { buildLabChangedSinceLastSummary } from './changed-since-last.js';
import type { LabInterpretationContext } from './interpretation-context.js';

const baseContext = (): LabInterpretationContext => ({
  version: 1,
  scope: 'confirmed_structured_facts_only',
  current: {
    documentId: 'current',
    collectedAt: '2026-08-01T12:00:00.000Z',
    results: [],
  },
  previous: {
    documentId: 'previous',
    collectedAt: '2026-07-01T12:00:00.000Z',
    results: [],
  },
  comparison: [],
  guardrails: {
    classificationIsNotDiagnosis: true,
    comparisonIsNotHealthOutcome: true,
    treatmentMutationAllowed: false,
    rawDocumentIncluded: false,
  },
});

describe('Lab changed-since-last summary', () => {
  it('maps comparison states to non-clinical deterministic change codes', () => {
    const context = baseContext();
    context.comparison = [
      { markerId: 'e', state: 'not_comparable' },
      { markerId: 'a', state: 'new' },
      { markerId: 'd', state: 'stable' },
      { markerId: 'c', state: 'classification_worsened' },
      { markerId: 'b', state: 'classification_improved' },
    ];

    expect(buildLabChangedSinceLastSummary(context)).toEqual({
      version: 1,
      baseline: 'previous_confirmed_panel',
      previousCollectedAt: '2026-07-01T12:00:00.000Z',
      currentCollectedAt: '2026-08-01T12:00:00.000Z',
      items: [
        { markerId: 'a', code: 'new_marker' },
        { markerId: 'b', code: 'classification_toward_reference' },
        { markerId: 'c', code: 'classification_away_from_reference' },
        { markerId: 'd', code: 'classification_stable' },
        { markerId: 'e', code: 'not_comparable' },
      ],
      guardrails: {
        describesHealthOutcome: false,
        impliesCausality: false,
        treatmentAdviceIncluded: false,
      },
    });
  });

  it('returns an explicit no-baseline summary for a first confirmed panel', () => {
    const context = baseContext();
    context.previous = null;
    context.comparison = [];

    const summary = buildLabChangedSinceLastSummary(context);

    expect(summary.baseline).toBe('none');
    expect(summary.previousCollectedAt).toBeNull();
    expect(summary.items).toEqual([]);
  });
});
