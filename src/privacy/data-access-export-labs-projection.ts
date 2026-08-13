import type { DataAccessExportLabsRecords } from '../repositories/data-access-export-labs-repository.js';

export const DATA_ACCESS_EXPORT_LABS_PROJECTION_SCHEMA_VERSION = 1 as const;
export const DATA_ACCESS_EXPORT_LABS_SURFACE_ID =
  'laboratory_results_and_documents' as const;

export type DataAccessExportLabsProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_LABS_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_LABS_SURFACE_ID;
  documents: readonly {
    id: string;
    status: string;
    fileName: string;
    mediaType: string;
    byteSize: number;
    uploadedAt: string | null;
    collectedAt: string | null;
    pageCount: number | null;
    failureCode: string | null;
    createdAt: string;
    updatedAt: string;
    confirmedAt: string | null;
  }[];
  extractedResults: readonly {
    id: string;
    documentId: string;
    sourceIndex: number;
    sourceLabel: string;
    sourceValue: number;
    sourceUnit: string;
    sourceReferenceText: string | null;
    referenceLow: number | null;
    referenceHigh: number | null;
    referenceUnit: string | null;
    confidence: {
      marker: number;
      value: number;
      unit: number;
      referenceInterval: number | null;
    };
    normalizedMarkerId: string | null;
    normalizedValue: number | null;
    normalizedUnit: string | null;
    semanticState: string;
    reviewState: string;
    createdAt: string;
    updatedAt: string;
  }[];
  confirmedResults: readonly {
    id: string;
    documentId: string;
    markerId: string;
    value: number;
    unit: string;
    sourceValue: number;
    sourceUnit: string;
    referenceLow: number | null;
    referenceHigh: number | null;
    referenceUnit: string | null;
    semanticState: string;
    collectedAt: string;
    createdAt: string;
  }[];
  interpretationRuns: readonly {
    id: string;
    documentId: string;
    status: string;
    contextVersion: number;
    outputVersion: number | null;
    provider: string | null;
    model: string | null;
    findingCount: number | null;
    inputMarkerCount: number;
    previousDocumentId: string | null;
    latencyMs: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    errorCode: string | null;
    createdAt: string;
    completedAt: string | null;
  }[];
};

const toIso = (value: Date | null): string | null =>
  value ? value.toISOString() : null;

export const projectDataAccessExportLabs = (
  records: DataAccessExportLabsRecords,
): DataAccessExportLabsProjection => ({
  schemaVersion: DATA_ACCESS_EXPORT_LABS_PROJECTION_SCHEMA_VERSION,
  surfaceId: DATA_ACCESS_EXPORT_LABS_SURFACE_ID,
  documents: records.documents.map((document) => ({
    id: document.id,
    status: document.status,
    fileName: document.originalFileName,
    mediaType: document.mediaType,
    byteSize: document.declaredByteSize,
    uploadedAt: toIso(document.uploadedAt),
    collectedAt: toIso(document.collectedAt),
    pageCount: document.pageCount,
    failureCode: document.failureCode,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
    confirmedAt: toIso(document.confirmedAt),
  })),
  extractedResults: records.drafts.map((draft) => ({
    id: draft.id,
    documentId: draft.documentId,
    sourceIndex: draft.sourceIndex,
    sourceLabel: draft.sourceLabel,
    sourceValue: draft.sourceValue,
    sourceUnit: draft.sourceUnit,
    sourceReferenceText: draft.sourceReferenceText,
    referenceLow: draft.referenceLow,
    referenceHigh: draft.referenceHigh,
    referenceUnit: draft.referenceUnit,
    confidence: {
      marker: draft.markerConfidence,
      value: draft.valueConfidence,
      unit: draft.unitConfidence,
      referenceInterval: draft.referenceIntervalConfidence,
    },
    normalizedMarkerId: draft.normalizedMarkerId,
    normalizedValue: draft.normalizedValue,
    normalizedUnit: draft.normalizedUnit,
    semanticState: draft.semanticState,
    reviewState: draft.reviewState,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
  })),
  confirmedResults: records.results.map((result) => ({
    id: result.id,
    documentId: result.documentId,
    markerId: result.markerId,
    value: result.value,
    unit: result.unit,
    sourceValue: result.sourceValue,
    sourceUnit: result.sourceUnit,
    referenceLow: result.referenceLow,
    referenceHigh: result.referenceHigh,
    referenceUnit: result.referenceUnit,
    semanticState: result.semanticState,
    collectedAt: result.collectedAt.toISOString(),
    createdAt: result.createdAt.toISOString(),
  })),
  interpretationRuns: records.interpretationRuns.map((run) => ({
    id: run.id,
    documentId: run.documentId,
    status: run.status,
    contextVersion: run.contextVersion,
    outputVersion: run.outputVersion,
    provider: run.provider,
    model: run.model,
    findingCount: run.findingCount,
    inputMarkerCount: run.inputMarkerCount,
    previousDocumentId: run.previousDocumentId,
    latencyMs: run.latencyMs,
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    errorCode: run.errorCode,
    createdAt: run.createdAt.toISOString(),
    completedAt: toIso(run.completedAt),
  })),
});
