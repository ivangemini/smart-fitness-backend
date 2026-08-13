import { describe, expect, it } from 'vitest';

import {
  normalizeExtractedLabResult,
  normalizeLabUnit,
  resolveBiomarkerDefinition,
} from './normalization.js';

describe('Labs normalization', () => {
  it('resolves bounded English and Russian aliases to stable marker ids', () => {
    expect(resolveBiomarkerDefinition('ALT')?.markerId).toBe(
      'alanine_aminotransferase',
    );
    expect(resolveBiomarkerDefinition('АЛТ')?.markerId).toBe(
      'alanine_aminotransferase',
    );
    expect(resolveBiomarkerDefinition('LDL-C')?.markerId).toBe(
      'ldl_cholesterol',
    );
    expect(resolveBiomarkerDefinition('unknown marker')).toBeNull();
  });

  it('normalizes only explicitly supported units', () => {
    expect(normalizeLabUnit('Ед/л')).toBe('U/L');
    expect(normalizeLabUnit('nmol/L')).toBe('nmol/L');
    expect(normalizeLabUnit('arbitrary')).toBeNull();
  });

  it('produces a canonical value only when the marker-unit pair is safe', () => {
    const extraction = {
      sourceLabel: 'АЛТ',
      sourceValue: 146,
      sourceUnit: 'Ед/л',
      confidence: { marker: 0.99, value: 0.99, unit: 0.99 },
    };

    expect(normalizeExtractedLabResult(extraction)).toEqual({
      markerId: 'alanine_aminotransferase',
      value: 146,
      unit: 'U/L',
    });

    expect(
      normalizeExtractedLabResult({
        ...extraction,
        sourceLabel: 'total testosterone',
        sourceUnit: 'ng/dL',
      }),
    ).toBeNull();
  });
});
