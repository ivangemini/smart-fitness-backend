import type {
  GetBiomarkerHistoryToolOutput,
  GetLabResultsToolOutput,
} from './context/lab-tool-contracts.js';

export const COACH_QUESTION_LABS_EVIDENCE_SCHEMA_VERSION = 1 as const;
const MAX_LABS_EVIDENCE_RESULTS = 50;

export type CoachQuestionLabsEvidence = {
  schemaVersion: typeof COACH_QUESTION_LABS_EVIDENCE_SCHEMA_VERSION;
  mode: 'overview' | 'marker_history';
  markerId: string | null;
  results: Array<{
    markerId: string;
    value: number;
    unit: string;
    referenceInterval: {
      low: number | null;
      high: number | null;
      unit: string;
    } | null;
    semanticState:
      | 'unknown'
      | 'in_range'
      | 'borderline'
      | 'out_of_range'
      | 'significantly_out_of_range';
    collectedAt: string;
  }>;
  resultsTruncated: boolean;
};

const minimizeResults = (
  results: GetLabResultsToolOutput['results'],
): CoachQuestionLabsEvidence['results'] =>
  results.slice(0, MAX_LABS_EVIDENCE_RESULTS).map((result) => ({
    markerId: result.markerId,
    value: result.value,
    unit: result.unit,
    referenceInterval: result.referenceInterval,
    semanticState: result.semanticState,
    collectedAt: result.collectedAt,
  }));

export const buildLabsOverviewQuestionEvidence = (
  output: GetLabResultsToolOutput,
): CoachQuestionLabsEvidence => ({
  schemaVersion: COACH_QUESTION_LABS_EVIDENCE_SCHEMA_VERSION,
  mode: 'overview',
  markerId: null,
  results: minimizeResults(output.results),
  resultsTruncated: output.results.length > MAX_LABS_EVIDENCE_RESULTS,
});

export const buildLabsMarkerHistoryQuestionEvidence = (
  output: GetBiomarkerHistoryToolOutput,
): CoachQuestionLabsEvidence => ({
  schemaVersion: COACH_QUESTION_LABS_EVIDENCE_SCHEMA_VERSION,
  mode: 'marker_history',
  markerId: output.markerId,
  results: minimizeResults(output.results),
  resultsTruncated: output.results.length > MAX_LABS_EVIDENCE_RESULTS,
});
