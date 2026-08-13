import type {
  LabDocumentRow,
  LabResultDraftRow,
  LabResultRow,
} from '../../schema/labs.js';

const toIso = (value: Date | null): string | null =>
  value?.toISOString() ?? null;

export const toLabDocumentDto = (row: LabDocumentRow) => ({
  id: row.id,
  status: row.status,
  fileName: row.originalFileName,
  mediaType: row.mediaType,
  byteSize: row.declaredByteSize,
  uploadExpiresAt: toIso(row.uploadExpiresAt),
  uploadedAt: toIso(row.uploadedAt),
  collectedAt: toIso(row.collectedAt),
  pageCount: row.pageCount,
  failureCode: row.failureCode,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  confirmedAt: toIso(row.confirmedAt),
});

export const toLabDraftDto = (row: LabResultDraftRow) => ({
  id: row.id,
  sourceIndex: row.sourceIndex,
  sourceLabel: row.sourceLabel,
  sourceValue: row.sourceValue,
  sourceUnit: row.sourceUnit,
  sourceReferenceText: row.sourceReferenceText,
  referenceInterval:
    row.referenceUnit &&
    (row.referenceLow !== null || row.referenceHigh !== null)
      ? {
          low: row.referenceLow,
          high: row.referenceHigh,
          unit: row.referenceUnit,
        }
      : null,
  confidence: {
    marker: row.markerConfidence,
    value: row.valueConfidence,
    unit: row.unitConfidence,
    referenceInterval: row.referenceIntervalConfidence,
  },
  normalized:
    row.normalizedMarkerId !== null &&
    row.normalizedValue !== null &&
    row.normalizedUnit !== null
      ? {
          markerId: row.normalizedMarkerId,
          value: row.normalizedValue,
          unit: row.normalizedUnit,
        }
      : null,
  semanticState: row.semanticState,
  reviewState: row.reviewState,
});

export const toLabResultDto = (row: LabResultRow) => ({
  id: row.id,
  documentId: row.documentId,
  markerId: row.markerId,
  value: row.value,
  unit: row.unit,
  sourceValue: row.sourceValue,
  sourceUnit: row.sourceUnit,
  referenceInterval:
    row.referenceUnit &&
    (row.referenceLow !== null || row.referenceHigh !== null)
      ? {
          low: row.referenceLow,
          high: row.referenceHigh,
          unit: row.referenceUnit,
        }
      : null,
  semanticState: row.semanticState,
  collectedAt: row.collectedAt.toISOString(),
});
