import { and, asc, eq, isNull } from 'drizzle-orm';

import {
  assertNonEmptyString,
  ValidationRepositoryError,
} from '../lib/repository-errors.js';
import { labInterpretationRuns } from '../schema/lab-interpretation-runs.js';
import { labDocuments, labResultDrafts, labResults } from '../schema/labs.js';
import { users } from '../schema/users.js';
import { DataAccessExportRepositoryBase } from './data-access-export-repository-base.js';

export const DATA_ACCESS_EXPORT_MAX_LAB_DOCUMENTS = 250 as const;
export const DATA_ACCESS_EXPORT_MAX_LAB_DRAFTS = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_LAB_RESULTS = 5_000 as const;
export const DATA_ACCESS_EXPORT_MAX_LAB_INTERPRETATION_RUNS = 1_000 as const;

export type DataAccessExportLabDocumentRecord = {
  id: string;
  status: string;
  originalFileName: string;
  mediaType: string;
  declaredByteSize: number;
  uploadedAt: Date | null;
  collectedAt: Date | null;
  pageCount: number | null;
  failureCode: string | null;
  createdAt: Date;
  updatedAt: Date;
  confirmedAt: Date | null;
};

export type DataAccessExportLabDraftRecord = {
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
  markerConfidence: number;
  valueConfidence: number;
  unitConfidence: number;
  referenceIntervalConfidence: number | null;
  normalizedMarkerId: string | null;
  normalizedValue: number | null;
  normalizedUnit: string | null;
  semanticState: string;
  reviewState: string;
  createdAt: Date;
  updatedAt: Date;
};

export type DataAccessExportLabResultRecord = {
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
  collectedAt: Date;
  createdAt: Date;
};

export type DataAccessExportLabInterpretationRunRecord = {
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
  createdAt: Date;
  completedAt: Date | null;
};

export type DataAccessExportLabsRecords = {
  documents: readonly DataAccessExportLabDocumentRecord[];
  drafts: readonly DataAccessExportLabDraftRecord[];
  results: readonly DataAccessExportLabResultRecord[];
  interpretationRuns: readonly DataAccessExportLabInterpretationRunRecord[];
};

export class DataAccessExportLabsRepository extends DataAccessExportRepositoryBase {
  async loadForUser(
    userId: string,
  ): Promise<DataAccessExportLabsRecords | null> {
    const ownerUserId = assertNonEmptyString(userId, 'userId');

    return this.execute(
      () =>
        this.inDataAccessExportSnapshot(async (transaction) => {
          const [owner] = await transaction
            .select({ activeOwner: users.id })
            .from(users)
            .where(and(eq(users.id, ownerUserId), isNull(users.deletedAt)))
            .limit(1);
          if (!owner) return null;

          const documents = await transaction
            .select({
              id: labDocuments.id,
              status: labDocuments.status,
              originalFileName: labDocuments.originalFileName,
              mediaType: labDocuments.mediaType,
              declaredByteSize: labDocuments.declaredByteSize,
              uploadedAt: labDocuments.uploadedAt,
              collectedAt: labDocuments.collectedAt,
              pageCount: labDocuments.pageCount,
              failureCode: labDocuments.failureCode,
              createdAt: labDocuments.createdAt,
              updatedAt: labDocuments.updatedAt,
              confirmedAt: labDocuments.confirmedAt,
            })
            .from(labDocuments)
            .where(eq(labDocuments.userId, ownerUserId))
            .orderBy(asc(labDocuments.createdAt), asc(labDocuments.id))
            .limit(DATA_ACCESS_EXPORT_MAX_LAB_DOCUMENTS + 1);
          if (documents.length > DATA_ACCESS_EXPORT_MAX_LAB_DOCUMENTS) {
            throw new ValidationRepositoryError(
              'Data export Lab document limit exceeded',
              {
                maxLabDocuments: DATA_ACCESS_EXPORT_MAX_LAB_DOCUMENTS,
              },
            );
          }

          const drafts = await transaction
            .select({
              id: labResultDrafts.id,
              documentId: labResultDrafts.documentId,
              sourceIndex: labResultDrafts.sourceIndex,
              sourceLabel: labResultDrafts.sourceLabel,
              sourceValue: labResultDrafts.sourceValue,
              sourceUnit: labResultDrafts.sourceUnit,
              sourceReferenceText: labResultDrafts.sourceReferenceText,
              referenceLow: labResultDrafts.referenceLow,
              referenceHigh: labResultDrafts.referenceHigh,
              referenceUnit: labResultDrafts.referenceUnit,
              markerConfidence: labResultDrafts.markerConfidence,
              valueConfidence: labResultDrafts.valueConfidence,
              unitConfidence: labResultDrafts.unitConfidence,
              referenceIntervalConfidence:
                labResultDrafts.referenceIntervalConfidence,
              normalizedMarkerId: labResultDrafts.normalizedMarkerId,
              normalizedValue: labResultDrafts.normalizedValue,
              normalizedUnit: labResultDrafts.normalizedUnit,
              semanticState: labResultDrafts.semanticState,
              reviewState: labResultDrafts.reviewState,
              createdAt: labResultDrafts.createdAt,
              updatedAt: labResultDrafts.updatedAt,
            })
            .from(labResultDrafts)
            .innerJoin(
              labDocuments,
              eq(labResultDrafts.documentId, labDocuments.id),
            )
            .where(eq(labDocuments.userId, ownerUserId))
            .orderBy(
              asc(labResultDrafts.documentId),
              asc(labResultDrafts.sourceIndex),
              asc(labResultDrafts.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_LAB_DRAFTS + 1);
          if (drafts.length > DATA_ACCESS_EXPORT_MAX_LAB_DRAFTS) {
            throw new ValidationRepositoryError(
              'Data export Lab draft limit exceeded',
              {
                maxLabDrafts: DATA_ACCESS_EXPORT_MAX_LAB_DRAFTS,
              },
            );
          }

          const results = await transaction
            .select({
              id: labResults.id,
              documentId: labResults.documentId,
              markerId: labResults.markerId,
              value: labResults.value,
              unit: labResults.unit,
              sourceValue: labResults.sourceValue,
              sourceUnit: labResults.sourceUnit,
              referenceLow: labResults.referenceLow,
              referenceHigh: labResults.referenceHigh,
              referenceUnit: labResults.referenceUnit,
              semanticState: labResults.semanticState,
              collectedAt: labResults.collectedAt,
              createdAt: labResults.createdAt,
            })
            .from(labResults)
            .where(eq(labResults.userId, ownerUserId))
            .orderBy(
              asc(labResults.collectedAt),
              asc(labResults.markerId),
              asc(labResults.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_LAB_RESULTS + 1);
          if (results.length > DATA_ACCESS_EXPORT_MAX_LAB_RESULTS) {
            throw new ValidationRepositoryError(
              'Data export Lab result limit exceeded',
              {
                maxLabResults: DATA_ACCESS_EXPORT_MAX_LAB_RESULTS,
              },
            );
          }

          const interpretationRuns = await transaction
            .select({
              id: labInterpretationRuns.id,
              documentId: labInterpretationRuns.documentId,
              status: labInterpretationRuns.status,
              contextVersion: labInterpretationRuns.contextVersion,
              outputVersion: labInterpretationRuns.outputVersion,
              provider: labInterpretationRuns.provider,
              model: labInterpretationRuns.model,
              findingCount: labInterpretationRuns.findingCount,
              inputMarkerCount: labInterpretationRuns.inputMarkerCount,
              previousDocumentId: labInterpretationRuns.previousDocumentId,
              latencyMs: labInterpretationRuns.latencyMs,
              inputTokens: labInterpretationRuns.inputTokens,
              outputTokens: labInterpretationRuns.outputTokens,
              errorCode: labInterpretationRuns.errorCode,
              createdAt: labInterpretationRuns.createdAt,
              completedAt: labInterpretationRuns.completedAt,
            })
            .from(labInterpretationRuns)
            .where(eq(labInterpretationRuns.userId, ownerUserId))
            .orderBy(
              asc(labInterpretationRuns.createdAt),
              asc(labInterpretationRuns.id),
            )
            .limit(DATA_ACCESS_EXPORT_MAX_LAB_INTERPRETATION_RUNS + 1);
          if (
            interpretationRuns.length >
            DATA_ACCESS_EXPORT_MAX_LAB_INTERPRETATION_RUNS
          ) {
            throw new ValidationRepositoryError(
              'Data export Lab interpretation run limit exceeded',
              {
                maxLabInterpretationRuns:
                  DATA_ACCESS_EXPORT_MAX_LAB_INTERPRETATION_RUNS,
              },
            );
          }

          return { documents, drafts, results, interpretationRuns };
        }),
      'Failed to load data export Labs projection',
    );
  }
}
