import { describe, expect, it } from 'vitest';

import type { LabInterpretationContext } from './interpretation-context.js';
import {
  LabInterpretationOutputContractError,
  validateLabInterpretationOutput,
} from './interpretation-output-contract.js';

const context: LabInterpretationContext = {
  version: 1,
  scope: 'confirmed_structured_facts_only',
  current: {
    documentId: 'current',
    collectedAt: '2026-08-01T12:00:00.000Z',
    results: [
      {
        markerId: 'marker-a',
        value: 5,
        unit: 'u',
        semanticState: 'in_range',
        referenceInterval: { low: 1, high: 10, unit: 'u' },
        collectedAt: '2026-08-01T12:00:00.000Z',
      },
    ],
  },
  previous: {
    documentId: 'previous',
    collectedAt: '2026-07-01T12:00:00.000Z',
    results: [
      {
        markerId: 'marker-a',
        value: 6,
        unit: 'u',
        semanticState: 'in_range',
        referenceInterval: { low: 1, high: 10, unit: 'u' },
        collectedAt: '2026-07-01T12:00:00.000Z',
      },
    ],
  },
  comparison: [{ markerId: 'marker-a', state: 'stable' }],
  guardrails: {
    classificationIsNotDiagnosis: true,
    comparisonIsNotHealthOutcome: true,
    treatmentMutationAllowed: false,
    rawDocumentIncluded: false,
  },
};

const validOutput = () => ({
  version: 1 as const,
  provider: 'test-provider',
  model: 'test-model',
  findings: [
    {
      kind: 'trend_context' as const,
      markerIds: ['marker-a'],
      summary: 'Structured explanation.',
      confidence: 0.9,
      sourceDocumentIds: ['previous', 'current'],
      sourceMarkerIds: ['marker-a'],
    },
  ],
});

describe('interpretation output contract', () => {
  it('accepts bounded findings that reference only input context', () => {
    expect(validateLabInterpretationOutput(validOutput(), context)).toEqual(
      validOutput(),
    );
  });

  it('rejects malformed runtime output without leaking TypeError', () => {
    expect(() =>
      validateLabInterpretationOutput({ version: 1, provider: 'x' }, context),
    ).toThrow(LabInterpretationOutputContractError);
    expect(() =>
      validateLabInterpretationOutput(
        {
          version: 1,
          provider: 'x',
          model: 'y',
          findings: [{ kind: 'trend_context', markerIds: null }],
        },
        context,
      ),
    ).toThrow(LabInterpretationOutputContractError);
  });

  it('rejects document references outside input context', () => {
    const output = validOutput();
    output.findings[0]!.sourceDocumentIds = ['foreign'];
    expect(() => validateLabInterpretationOutput(output, context)).toThrow(
      LabInterpretationOutputContractError,
    );
  });

  it('rejects marker references outside input context', () => {
    const output = validOutput();
    output.findings[0]!.markerIds = ['marker-b'];
    output.findings[0]!.sourceMarkerIds = ['marker-b'];
    expect(() => validateLabInterpretationOutput(output, context)).toThrow(
      LabInterpretationOutputContractError,
    );
  });

  it('rejects missing provenance, invalid confidence and unbounded summaries', () => {
    const missingSource = validOutput();
    missingSource.findings[0]!.sourceMarkerIds = [];
    expect(() =>
      validateLabInterpretationOutput(missingSource, context),
    ).toThrow(LabInterpretationOutputContractError);

    const badConfidence = validOutput();
    badConfidence.findings[0]!.confidence = 2;
    expect(() =>
      validateLabInterpretationOutput(badConfidence, context),
    ).toThrow(LabInterpretationOutputContractError);

    const longSummary = validOutput();
    longSummary.findings[0]!.summary = 'x'.repeat(601);
    expect(() => validateLabInterpretationOutput(longSummary, context)).toThrow(
      LabInterpretationOutputContractError,
    );
  });
});
