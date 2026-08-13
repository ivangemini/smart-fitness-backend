import { describe, expect, it } from 'vitest';

import { classifyLabResult } from './classification.js';

const interval = {
  low: 0,
  high: 40,
  unit: 'U/L',
  source: 'laboratory_report' as const,
};

describe('classifyLabResult', () => {
  it('returns unknown without a usable laboratory interval', () => {
    expect(classifyLabResult({ value: 10 })).toBe('unknown');
    expect(
      classifyLabResult({
        value: 10,
        interval: { unit: 'U/L', source: 'laboratory_report' },
      }),
    ).toBe('unknown');
  });

  it('treats laboratory interval boundaries as in range', () => {
    expect(classifyLabResult({ value: 0, interval })).toBe('in_range');
    expect(classifyLabResult({ value: 40, interval })).toBe('in_range');
  });

  it('does not invent borderline or significant thresholds by default', () => {
    expect(classifyLabResult({ value: 41, interval })).toBe('out_of_range');
    expect(classifyLabResult({ value: 140, interval })).toBe('out_of_range');
  });

  it('uses an explicit curated policy when one is supplied', () => {
    const policy = {
      borderlineMax: { absolute: 3 },
      significantMin: { ratio: 0.5 },
    };

    expect(classifyLabResult({ value: 42, interval, policy })).toBe(
      'borderline',
    );
    expect(classifyLabResult({ value: 50, interval, policy })).toBe(
      'out_of_range',
    );
    expect(classifyLabResult({ value: 60, interval, policy })).toBe(
      'significantly_out_of_range',
    );
  });
});
