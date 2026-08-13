import type { LabInterpretationContext } from './interpretation-context.js';

export type LabInterpretationOutputFinding = {
  kind: 'reference_context' | 'trend_context' | 'data_quality_context';
  markerIds: string[];
  summary: string;
  confidence: number;
  sourceDocumentIds: string[];
  sourceMarkerIds: string[];
};

export type LabInterpretationOutput = {
  version: 1;
  provider: string;
  model: string;
  findings: LabInterpretationOutputFinding[];
};

export class LabInterpretationOutputContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LabInterpretationOutputContractError';
  }
}

const unique = (values: readonly string[]) => new Set(values).size === values.length;

export const validateLabInterpretationOutput = (
  output: LabInterpretationOutput,
  context: LabInterpretationContext,
): LabInterpretationOutput => {
  if (output.version !== 1 || !output.provider.trim() || !output.model.trim()) {
    throw new LabInterpretationOutputContractError('Output envelope is invalid');
  }
  if (output.findings.length > 12) {
    throw new LabInterpretationOutputContractError('Too many output findings');
  }

  const documentIds = new Set([
    context.current.documentId,
    ...(context.previous ? [context.previous.documentId] : []),
  ]);
  const markerIds = new Set([
    ...context.current.results.map((result) => result.markerId),
    ...(context.previous?.results.map((result) => result.markerId) ?? []),
  ]);

  for (const finding of output.findings) {
    if (
      finding.markerIds.length === 0 ||
      finding.markerIds.length > 8 ||
      finding.sourceDocumentIds.length === 0 ||
      finding.sourceDocumentIds.length > 2 ||
      finding.sourceMarkerIds.length === 0 ||
      finding.sourceMarkerIds.length > 8
    ) {
      throw new LabInterpretationOutputContractError('Finding bounds are invalid');
    }
    if (!unique(finding.markerIds) || !unique(finding.sourceDocumentIds) || !unique(finding.sourceMarkerIds)) {
      throw new LabInterpretationOutputContractError('Finding references must be unique');
    }
    if (!Number.isFinite(finding.confidence) || finding.confidence < 0 || finding.confidence > 1) {
      throw new LabInterpretationOutputContractError('Finding confidence is invalid');
    }
    if (!finding.summary.trim() || finding.summary.length > 600) {
      throw new LabInterpretationOutputContractError('Finding summary is invalid');
    }
    if (
      finding.sourceDocumentIds.some((id) => !documentIds.has(id)) ||
      finding.sourceMarkerIds.some((id) => !markerIds.has(id)) ||
      finding.markerIds.some((id) => !markerIds.has(id))
    ) {
      throw new LabInterpretationOutputContractError('Finding references are outside the input context');
    }
    if (finding.markerIds.some((id) => !finding.sourceMarkerIds.includes(id))) {
      throw new LabInterpretationOutputContractError('Finding is missing marker provenance');
    }
  }

  return output;
};
