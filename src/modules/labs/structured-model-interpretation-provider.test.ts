import { describe, expect, it, vi } from 'vitest';

import type { LabInterpretationContext } from './interpretation-context.js';
import { StructuredModelLabInterpretationProvider } from './structured-model-interpretation-provider.js';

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
  previous: null,
  comparison: [],
  guardrails: {
    classificationIsNotDiagnosis: true,
    comparisonIsNotHealthOutcome: true,
    treatmentMutationAllowed: false,
    rawDocumentIncluded: false,
  },
};

describe('StructuredModelLabInterpretationProvider', () => {
  it('uses transport provider/model metadata rather than generated provenance fields', async () => {
    const generateStructured = vi.fn(async (input: unknown) => {
      void input;
      return {
        provider: 'transport-provider',
        model: 'transport-model',
        latencyMs: 18,
        usage: { inputTokens: 80, outputTokens: 15 },
        output: {
          version: 1,
          provider: 'invented-provider',
          model: 'invented-model',
          findings: [
            {
              kind: 'reference_context',
              markerIds: ['marker-a'],
              summary: 'Bounded finding.',
              confidence: 0.8,
              sourceDocumentIds: ['current'],
              sourceMarkerIds: ['marker-a'],
            },
          ],
        },
      };
    });
    const provider = new StructuredModelLabInterpretationProvider({
      generateStructured,
    } as never);

    await expect(provider.generate(context)).resolves.toMatchObject({
      provider: 'transport-provider',
      model: 'transport-model',
      output: {
        provider: 'transport-provider',
        model: 'transport-model',
      },
      latencyMs: 18,
    });
    expect(generateStructured).toHaveBeenCalledWith(
      expect.objectContaining({
        agentName: 'labs_interpretation',
        schemaVersion: 'labs-interpretation-output-v1',
        promptVersion: 'labs-interpretation-v1',
        input: { context },
      }),
    );
    expect(JSON.stringify(generateStructured.mock.calls[0]?.[0])).not.toContain(
      'objectKey',
    );
  });

  it('fails closed when the model output is not a structured envelope', async () => {
    const provider = new StructuredModelLabInterpretationProvider({
      generateStructured: vi.fn(async () => ({
        provider: 'p',
        model: 'm',
        latencyMs: 1,
        output: 'not-an-object',
      })),
    } as never);

    await expect(provider.generate(context)).rejects.toThrow(
      'LAB_INTERPRETATION_OUTPUT_INVALID',
    );
  });
});
