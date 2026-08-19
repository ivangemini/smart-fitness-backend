import { describe, expect, it } from 'vitest';

import {
  buildLabsMarkerHistoryQuestionEvidence,
  buildLabsOverviewQuestionEvidence,
} from './question-labs-evidence.js';

const fact = (markerId: string, value: number, collectedAt: string) => ({
  markerId,
  value,
  unit: 'ng/mL',
  referenceInterval: { low: 20, high: 300, unit: 'ng/mL' },
  semanticState: 'in_range' as const,
  collectedAt,
});

describe('Labs question evidence', () => {
  it('keeps overview evidence bounded and structured-only', () => {
    const output = buildLabsOverviewQuestionEvidence({
      version: 1,
      results: Array.from({ length: 60 }, (_, index) =>
        fact(`marker_${index}`, index, '2026-08-19T00:00:00.000Z'),
      ),
    });

    expect(output.mode).toBe('overview');
    expect(output.markerId).toBeNull();
    expect(output.results).toHaveLength(50);
    expect(output.resultsTruncated).toBe(true);
    expect(JSON.stringify(output)).not.toContain('documentId');
    expect(JSON.stringify(output)).not.toContain('sourceValue');
    expect(JSON.stringify(output)).not.toContain('extractedText');
    expect(JSON.stringify(output)).not.toContain('provider');
  });

  it('preserves only one marker history and its canonical id', () => {
    const output = buildLabsMarkerHistoryQuestionEvidence({
      version: 1,
      markerId: 'ferritin',
      results: [
        fact('ferritin', 48, '2026-06-01T00:00:00.000Z'),
        fact('ferritin', 61, '2026-08-01T00:00:00.000Z'),
      ],
    });

    expect(output).toMatchObject({
      mode: 'marker_history',
      markerId: 'ferritin',
      resultsTruncated: false,
    });
    expect(output.results.map((item) => item.value)).toEqual([48, 61]);
  });
});
