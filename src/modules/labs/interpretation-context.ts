import type { LabResultSemanticState } from './contracts.js';
import type { LabPanelComparisonState } from './panel-comparison.js';

export const LAB_INTERPRETATION_CONTEXT_VERSION = 1 as const;

export type LabInterpretationResultFact = {
  markerId: string;
  value: number;
  unit: string;
  semanticState: LabResultSemanticState;
  referenceInterval: {
    low: number | null;
    high: number | null;
    unit: string;
  } | null;
  collectedAt: string;
};

export type LabInterpretationComparisonFact = {
  markerId: string;
  state: LabPanelComparisonState;
};

export type LabInterpretationContext = {
  version: typeof LAB_INTERPRETATION_CONTEXT_VERSION;
  scope: 'confirmed_structured_facts_only';
  current: {
    documentId: string;
    collectedAt: string;
    results: LabInterpretationResultFact[];
  };
  previous: {
    documentId: string;
    collectedAt: string;
    results: LabInterpretationResultFact[];
  } | null;
  comparison: LabInterpretationComparisonFact[];
  guardrails: {
    classificationIsNotDiagnosis: true;
    comparisonIsNotHealthOutcome: true;
    treatmentMutationAllowed: false;
    rawDocumentIncluded: false;
  };
};
