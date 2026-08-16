export type LabDocumentStatus =
  | 'pending_upload'
  | 'uploaded'
  | 'processing'
  | 'review_required'
  | 'confirmed'
  | 'failed';

export type LabResultSemanticState =
  | 'unknown'
  | 'in_range'
  | 'borderline'
  | 'out_of_range'
  | 'significantly_out_of_range';

export type LabFieldConfidence = {
  marker: number;
  value: number;
  unit: number;
  referenceInterval?: number | undefined;
};

export type LabReferenceInterval = {
  low?: number | undefined;
  high?: number | undefined;
  unit: string;
  source: 'laboratory_report';
};

export type LabExtractedResultDraft = {
  sourceLabel: string;
  sourceValue: number;
  sourceUnit: string;
  sourceReferenceText?: string | undefined;
  referenceInterval?: LabReferenceInterval | undefined;
  confidence: LabFieldConfidence;
};

export type LabNormalizedValue = {
  markerId: string;
  value: number;
  unit: string;
};

export type LabResultDraft = {
  extraction: LabExtractedResultDraft;
  normalized: LabNormalizedValue | null;
  semanticState: LabResultSemanticState;
};

export type LabDocumentMediaType =
  'application/pdf' | 'image/jpeg' | 'image/png' | 'image/heic';

export type LabDocumentExtractionRequest = {
  documentId: string;
  mediaType: LabDocumentMediaType;
  bytes: Buffer;
};

export type LabDocumentExtractionResponse = {
  provider: string;
  providerRequestId?: string;
  pageCount?: number;
  results: LabExtractedResultDraft[];
};

export interface LabDocumentExtractionProvider {
  extract(
    request: LabDocumentExtractionRequest,
  ): Promise<LabDocumentExtractionResponse>;
}

export type ConfirmedLabResultForInterpretation = {
  markerId: string;
  collectedAt: string;
  value: number;
  unit: string;
  referenceInterval?: LabReferenceInterval;
  semanticState: LabResultSemanticState;
};

export type LabInterpretationRequest = {
  documentId: string;
  results: ConfirmedLabResultForInterpretation[];
};

export type LabInterpretationFinding = {
  markerIds: string[];
  summary: string;
  confidence: number;
};

export type LabInterpretationResponse = {
  provider: string;
  model: string;
  findings: LabInterpretationFinding[];
};

export interface LabInterpretationProvider {
  interpret(
    request: LabInterpretationRequest,
  ): Promise<LabInterpretationResponse>;
}
