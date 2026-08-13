export {
  classifyLabResult,
  type LabDeviationPolicy,
} from './classification.js';
export type {
  ConfirmedLabResultForInterpretation,
  LabDocumentExtractionProvider,
  LabDocumentExtractionRequest,
  LabDocumentExtractionResponse,
  LabDocumentStatus,
  LabExtractedResultDraft,
  LabFieldConfidence,
  LabInterpretationFinding,
  LabInterpretationProvider,
  LabInterpretationRequest,
  LabInterpretationResponse,
  LabNormalizedValue,
  LabReferenceInterval,
  LabResultDraft,
  LabResultSemanticState,
} from './contracts.js';
export {
  normalizeExtractedLabResult,
  normalizeLabUnit,
  resolveBiomarkerDefinition,
} from './normalization.js';
export {
  assertLabDocumentTransition,
  canTransitionLabDocument,
  InvalidLabDocumentTransitionError,
} from './processing.js';
