import { describe, expect, it } from 'vitest';

import {
  COACH_LAB_EXPOSURE_POLICY,
  COACH_LAB_TOOL_CONTRACT_VERSION,
  compareLabPanelsToolOutputSchema,
  getLabResultsToolOutputSchema,
} from './lab-tool-contracts.js';

const fact = {
  markerId: 'glucose',
  value: 5.1,
  unit: 'mmol/L',
  referenceInterval: { low: 3.9, high: 5.5, unit: 'mmol/L' },
  semanticState: 'in_range' as const,
  collectedAt: '2026-08-15T08:00:00.000Z',
};

describe('Coach Labs exposure contract', () => {
  it('keeps the model/tool boundary limited to confirmed structured facts', () => {
    expect(COACH_LAB_EXPOSURE_POLICY).toEqual({
      scope: 'confirmed_structured_facts_only',
      rawDocumentIncluded: false,
      extractedTextIncluded: false,
      providerPayloadIncluded: false,
      treatmentMutationAllowed: false,
    });
  });

  it('rejects raw document, OCR and provider fields instead of silently stripping them', () => {
    expect(() =>
      getLabResultsToolOutputSchema.parse({
        version: COACH_LAB_TOOL_CONTRACT_VERSION,
        results: [
          {
            ...fact,
            documentId: 'private-document-id',
            rawDocument: 'base64-private-payload',
            extractedText: 'private OCR text',
            providerPayload: { hidden: true },
          },
        ],
      }),
    ).toThrow();
  });

  it('rejects private extras inside comparison facts as well', () => {
    expect(() =>
      compareLabPanelsToolOutputSchema.parse({
        version: COACH_LAB_TOOL_CONTRACT_VERSION,
        previousCollectedAt: '2026-07-15T08:00:00.000Z',
        currentCollectedAt: '2026-08-15T08:00:00.000Z',
        items: [
          {
            markerId: 'glucose',
            state: 'stable',
            previous: fact,
            current: {
              ...fact,
              sourceDraftId: 'private-draft-id',
            },
          },
        ],
      }),
    ).toThrow();
  });
});
