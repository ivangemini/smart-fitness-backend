import { describe, expect, it } from 'vitest';

import {
  buildLabResultDraft,
  getLabResultReviewReasons,
  isValidLabFieldConfidence,
} from './draft.js';

const extraction = {
  sourceLabel: 'АЛТ',
  sourceValue: 42,
  sourceUnit: 'Ед/л',
  referenceInterval: {
    low: 0,
    high: 40,
    unit: 'Ед/л',
    source: 'laboratory_report' as const,
  },
  confidence: {
    marker: 0.99,
    value: 0.99,
    unit: 0.99,
    referenceInterval: 0.99,
  },
};

describe('Labs draft helpers', () => {
  it('builds a draft without promoting it to a confirmed result', () => {
    expect(buildLabResultDraft(extraction)).toEqual({
      extraction,
      normalized: {
        markerId: 'alanine_aminotransferase',
        value: 42,
        unit: 'U/L',
      },
      semanticState: 'out_of_range',
    });
  });

  it('refuses to classify a reference interval with a mismatched unit', () => {
    expect(
      buildLabResultDraft({
        ...extraction,
        referenceInterval: { ...extraction.referenceInterval, unit: 'nmol/L' },
      }).semanticState,
    ).toBe('unknown');
  });

  it('reports low-confidence and unresolved normalization fields for review', () => {
    expect(
      getLabResultReviewReasons(
        {
          ...extraction,
          sourceLabel: 'unmapped marker',
          confidence: { ...extraction.confidence, value: 0.75 },
        },
        { marker: 0.9, value: 0.9, unit: 0.9, referenceInterval: 0.9 },
      ),
    ).toEqual(['value_confidence', 'normalization_unresolved']);
  });

  it('rejects confidence values outside the provider-neutral 0..1 contract', () => {
    expect(isValidLabFieldConfidence(extraction.confidence)).toBe(true);
    expect(
      isValidLabFieldConfidence({ ...extraction.confidence, marker: 1.2 }),
    ).toBe(false);
  });
});
