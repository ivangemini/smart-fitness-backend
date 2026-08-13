import { and, asc, desc, eq } from 'drizzle-orm';

import type { LabDocumentStatus } from '../modules/labs/index.js';
import {
  labDocuments,
  labProcessingJobs,
  labResultDrafts,
  labResults,
  type LabDocumentRow,
  type LabProcessingJobRow,
  type LabResultDraftRow,
  type LabResultRow,
} from '../schema/labs.js';
import { BaseRepository } from './base.js';

export type CreateLabDocumentRowInput = {
  id: string;
  userId: string;
  originalFileName: string;
  mediaType: string;
  declaredByteSize: number;
  objectKey: string;
  uploadExpiresAt: Date;
  now: Date;
};

export type PersistLabDraftInput = {
  sourceIndex: number;
  sourceLabel: string;
  sourceValue: number;
  sourceUnit: string;
  sourceReferenceText?: string;
  referenceLow?: number;
  referenceHigh?: number;
  referenceUnit?: string;
  markerConfidence: number;
  valueConfidence: number;
  unitConfidence: number;
  referenceIntervalConfidence?: number;
  normalizedMarkerId?: string;
  normalizedValue?: number;
  normalizedUnit?: string;
  semanticState: string;
};

export type UpdateLabDraftReviewInput = {
  userId: string;
  documentId: string;
  draftId: string;
  reviewState: 'accepted' | 'corrected' | 'excluded';
  sourceLabel?: string;
  sourceValue?: number;
  sourceUnit?: string;
  sourceReferenceText?: string | null;
  referenceLow?: number | null;
  referenceHigh?: number | null;
  referenceUnit?: string | null;
  normalizedMarkerId?: string | null;
  normalizedValue?: number | null;
  normalizedUnit?: string | null;
  semanticState?: string;
  now: Date;
};

export class LabRepository extends BaseRepository {
  async createPendingDocument(
    input: CreateLabDocumentRowInput,
  ): Promise<LabDocumentRow> {
    return this.execute(async () => {
      const [created] = await this.db
        .insert(labDocuments)
        .values({
          id: input.id,
          userId: input.userId,
          status: 'pending_upload',
          originalFileName: input.originalFileName,
          mediaType: input.mediaType,
          declaredByteSize: input.declaredByteSize,
          objectKey: input.objectKey,
          uploadExpiresAt: input.uploadExpiresAt,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .returning();

      if (!created) throw new Error('Lab document insert returned no row');
      return created;
    }, 'Failed to create Lab document');
  }

  async getOwnedDocument(
    userId: string,
    documentId: string,
  ): Promise<LabDocumentRow | null> {
    return this.execute(async () => {
      const [row] = await this.db
        .select()
        .from(labDocuments)
        .where(
          and(eq(labDocuments.id, documentId), eq(labDocuments.userId, userId)),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load owned Lab document');
  }

  async listOwnedDocuments(
    userId: string,
    limit = 50,
  ): Promise<LabDocumentRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(labDocuments)
          .where(eq(labDocuments.userId, userId))
          .orderBy(desc(labDocuments.createdAt), desc(labDocuments.id))
          .limit(limit),
      'Failed to list owned Lab documents',
    );
  }

  async deletePendingDocument(
    userId: string,
    documentId: string,
  ): Promise<LabDocumentRow | null> {
    return this.execute(async () => {
      const [deleted] = await this.db
        .delete(labDocuments)
        .where(
          and(
            eq(labDocuments.id, documentId),
            eq(labDocuments.userId, userId),
            eq(labDocuments.status, 'pending_upload'),
          ),
        )
        .returning();
      return deleted ?? null;
    }, 'Failed to delete pending Lab document');
  }

  async markUploadedAndQueueExtraction(input: {
    userId: string;
    documentId: string;
    now: Date;
  }): Promise<LabDocumentRow | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [updated] = await db
            .update(labDocuments)
            .set({
              status: 'uploaded',
              uploadedAt: input.now,
              updatedAt: input.now,
            })
            .where(
              and(
                eq(labDocuments.id, input.documentId),
                eq(labDocuments.userId, input.userId),
                eq(labDocuments.status, 'pending_upload'),
              ),
            )
            .returning();
          if (!updated) return null;

          await db.insert(labProcessingJobs).values({
            documentId: input.documentId,
            kind: 'extract',
            status: 'queued',
            availableAt: input.now,
            createdAt: input.now,
            updatedAt: input.now,
          });
          return updated;
        }),
      'Failed to finalize Lab document upload',
    );
  }

  async transitionOwnedDocument(input: {
    userId: string;
    documentId: string;
    from: LabDocumentStatus;
    to: LabDocumentStatus;
    now: Date;
    failureCode?: string | null;
  }): Promise<LabDocumentRow | null> {
    return this.execute(async () => {
      const [updated] = await this.db
        .update(labDocuments)
        .set({
          status: input.to,
          failureCode: input.failureCode ?? null,
          updatedAt: input.now,
        })
        .where(
          and(
            eq(labDocuments.id, input.documentId),
            eq(labDocuments.userId, input.userId),
            eq(labDocuments.status, input.from),
          ),
        )
        .returning();
      return updated ?? null;
    }, 'Failed to transition Lab document');
  }

  async replaceDraftsAndRequireReview(input: {
    userId: string;
    documentId: string;
    expectedStatus: 'processing';
    pageCount?: number;
    drafts: readonly PersistLabDraftInput[];
    now: Date;
  }): Promise<LabDocumentRow | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [document] = await db
            .select({ id: labDocuments.id })
            .from(labDocuments)
            .where(
              and(
                eq(labDocuments.id, input.documentId),
                eq(labDocuments.userId, input.userId),
                eq(labDocuments.status, input.expectedStatus),
              ),
            )
            .limit(1);
          if (!document) return null;

          await db
            .delete(labResultDrafts)
            .where(eq(labResultDrafts.documentId, input.documentId));
          if (input.drafts.length > 0) {
            await db.insert(labResultDrafts).values(
              input.drafts.map((draft) => ({
                documentId: input.documentId,
                sourceIndex: draft.sourceIndex,
                sourceLabel: draft.sourceLabel,
                sourceValue: draft.sourceValue,
                sourceUnit: draft.sourceUnit,
                sourceReferenceText: draft.sourceReferenceText,
                referenceLow: draft.referenceLow,
                referenceHigh: draft.referenceHigh,
                referenceUnit: draft.referenceUnit,
                markerConfidence: draft.markerConfidence,
                valueConfidence: draft.valueConfidence,
                unitConfidence: draft.unitConfidence,
                referenceIntervalConfidence: draft.referenceIntervalConfidence,
                normalizedMarkerId: draft.normalizedMarkerId,
                normalizedValue: draft.normalizedValue,
                normalizedUnit: draft.normalizedUnit,
                semanticState: draft.semanticState,
                reviewState: 'unreviewed',
                createdAt: input.now,
                updatedAt: input.now,
              })),
            );
          }

          const [updated] = await db
            .update(labDocuments)
            .set({
              status: 'review_required',
              pageCount: input.pageCount,
              failureCode: null,
              updatedAt: input.now,
            })
            .where(
              and(
                eq(labDocuments.id, input.documentId),
                eq(labDocuments.userId, input.userId),
                eq(labDocuments.status, input.expectedStatus),
              ),
            )
            .returning();
          return updated ?? null;
        }),
      'Failed to persist extracted Lab drafts',
    );
  }

  async listOwnedDrafts(
    userId: string,
    documentId: string,
  ): Promise<LabResultDraftRow[]> {
    return this.execute(async () => {
      const [owned] = await this.db
        .select({ id: labDocuments.id })
        .from(labDocuments)
        .where(
          and(eq(labDocuments.id, documentId), eq(labDocuments.userId, userId)),
        )
        .limit(1);
      if (!owned) return [];

      return this.db
        .select()
        .from(labResultDrafts)
        .where(eq(labResultDrafts.documentId, documentId))
        .orderBy(asc(labResultDrafts.sourceIndex), asc(labResultDrafts.id));
    }, 'Failed to list owned Lab result drafts');
  }

  async updateOwnedDraftReview(
    input: UpdateLabDraftReviewInput,
  ): Promise<LabResultDraftRow | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [owned] = await db
            .select({ id: labDocuments.id })
            .from(labDocuments)
            .where(
              and(
                eq(labDocuments.id, input.documentId),
                eq(labDocuments.userId, input.userId),
                eq(labDocuments.status, 'review_required'),
              ),
            )
            .limit(1);
          if (!owned) return null;

          const [updated] = await db
            .update(labResultDrafts)
            .set({
              reviewState: input.reviewState,
              sourceLabel: input.sourceLabel,
              sourceValue: input.sourceValue,
              sourceUnit: input.sourceUnit,
              sourceReferenceText: input.sourceReferenceText,
              referenceLow: input.referenceLow,
              referenceHigh: input.referenceHigh,
              referenceUnit: input.referenceUnit,
              normalizedMarkerId: input.normalizedMarkerId,
              normalizedValue: input.normalizedValue,
              normalizedUnit: input.normalizedUnit,
              semanticState: input.semanticState,
              updatedAt: input.now,
            })
            .where(
              and(
                eq(labResultDrafts.id, input.draftId),
                eq(labResultDrafts.documentId, input.documentId),
              ),
            )
            .returning();
          return updated ?? null;
        }),
      'Failed to update Lab result review',
    );
  }

  async confirmOwnedDocument(input: {
    userId: string;
    documentId: string;
    collectedAt: Date;
    now: Date;
  }): Promise<LabDocumentRow | null> {
    return this.execute(
      () =>
        this.inTransaction(async (db) => {
          const [document] = await db
            .select({ id: labDocuments.id })
            .from(labDocuments)
            .where(
              and(
                eq(labDocuments.id, input.documentId),
                eq(labDocuments.userId, input.userId),
                eq(labDocuments.status, 'review_required'),
              ),
            )
            .limit(1);
          if (!document) return null;

          const drafts = await db
            .select()
            .from(labResultDrafts)
            .where(eq(labResultDrafts.documentId, input.documentId))
            .orderBy(asc(labResultDrafts.sourceIndex));
          if (drafts.some((draft) => draft.reviewState === 'unreviewed')) {
            throw new Error('Lab document still contains unreviewed results');
          }

          const included = drafts.filter(
            (draft) => draft.reviewState !== 'excluded',
          );
          if (
            included.some(
              (draft) =>
                draft.normalizedMarkerId === null ||
                draft.normalizedValue === null ||
                draft.normalizedUnit === null,
            )
          ) {
            throw new Error(
              'Reviewed Lab result has no canonical normalized value',
            );
          }

          if (included.length > 0) {
            await db.insert(labResults).values(
              included.map((draft) => ({
                userId: input.userId,
                documentId: input.documentId,
                sourceDraftId: draft.id,
                markerId: draft.normalizedMarkerId!,
                value: draft.normalizedValue!,
                unit: draft.normalizedUnit!,
                sourceValue: draft.sourceValue,
                sourceUnit: draft.sourceUnit,
                referenceLow: draft.referenceLow,
                referenceHigh: draft.referenceHigh,
                referenceUnit: draft.referenceUnit,
                semanticState: draft.semanticState,
                collectedAt: input.collectedAt,
                createdAt: input.now,
              })),
            );
          }

          const [updated] = await db
            .update(labDocuments)
            .set({
              status: 'confirmed',
              collectedAt: input.collectedAt,
              confirmedAt: input.now,
              updatedAt: input.now,
            })
            .where(
              and(
                eq(labDocuments.id, input.documentId),
                eq(labDocuments.userId, input.userId),
                eq(labDocuments.status, 'review_required'),
              ),
            )
            .returning();
          return updated ?? null;
        }),
      'Failed to confirm Lab document',
    );
  }

  async listConfirmedMarkerHistory(input: {
    userId: string;
    markerId: string;
    limit?: number;
  }): Promise<LabResultRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(labResults)
          .where(
            and(
              eq(labResults.userId, input.userId),
              eq(labResults.markerId, input.markerId),
            ),
          )
          .orderBy(asc(labResults.collectedAt), asc(labResults.id))
          .limit(input.limit ?? 200),
      'Failed to load Lab marker history',
    );
  }

  async listQueuedJobs(limit = 25): Promise<LabProcessingJobRow[]> {
    return this.execute(
      () =>
        this.db
          .select()
          .from(labProcessingJobs)
          .where(eq(labProcessingJobs.status, 'queued'))
          .orderBy(
            asc(labProcessingJobs.availableAt),
            asc(labProcessingJobs.createdAt),
            asc(labProcessingJobs.id),
          )
          .limit(limit),
      'Failed to list queued Lab jobs',
    );
  }
}
