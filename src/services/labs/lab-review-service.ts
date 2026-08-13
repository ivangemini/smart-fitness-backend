import {
  buildLabResultDraft,
  type LabExtractedResultDraft,
} from '../../modules/labs/index.js';
import type { LabRepository } from '../../repositories/lab-repository.js';
import type { LabDocumentRow, LabResultDraftRow } from '../../schema/labs.js';

export const LAB_REVIEW_ERROR_CODES = [
  'LAB_REVIEW_DOCUMENT_NOT_FOUND',
  'LAB_REVIEW_NOT_AVAILABLE',
  'LAB_REVIEW_DRAFT_NOT_FOUND',
  'LAB_REVIEW_INVALID_CORRECTION',
  'LAB_REVIEW_INCOMPLETE',
] as const;

export type LabReviewErrorCode = (typeof LAB_REVIEW_ERROR_CODES)[number];

export class LabReviewServiceError extends Error {
  constructor(
    readonly code: LabReviewErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'LabReviewServiceError';
  }
}

export type LabReviewStore = Pick<
  LabRepository,
  | 'confirmOwnedDocument'
  | 'getOwnedDocument'
  | 'listOwnedDrafts'
  | 'updateOwnedDraftReview'
>;

export type LabReviewBundle = {
  document: LabDocumentRow;
  drafts: LabResultDraftRow[];
};

export type LabManualCorrection = Omit<LabExtractedResultDraft, 'confidence'>;

export class LabReviewService {
  constructor(
    private readonly store: LabReviewStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getReview(
    userId: string,
    documentId: string,
  ): Promise<LabReviewBundle> {
    const document = await this.requireReviewDocument(userId, documentId);
    const drafts = await this.store.listOwnedDrafts(userId, documentId);
    return { document, drafts };
  }

  async acceptDraft(
    userId: string,
    documentId: string,
    draftId: string,
  ): Promise<LabResultDraftRow> {
    await this.requireReviewDocument(userId, documentId);
    const existing = await this.requireOwnedDraft(userId, documentId, draftId);
    if (
      existing.normalizedMarkerId === null ||
      existing.normalizedValue === null ||
      existing.normalizedUnit === null
    ) {
      throw new LabReviewServiceError(
        'LAB_REVIEW_INVALID_CORRECTION',
        'Lab result cannot be accepted until its marker and unit are normalized',
      );
    }

    const updated = await this.store.updateOwnedDraftReview({
      userId,
      documentId,
      draftId,
      reviewState: 'accepted',
      now: this.now(),
    });
    if (!updated) return this.throwDraftNotFound();
    return updated;
  }

  async correctDraft(
    userId: string,
    documentId: string,
    draftId: string,
    correction: LabManualCorrection,
  ): Promise<LabResultDraftRow> {
    await this.requireReviewDocument(userId, documentId);
    const existing = await this.requireOwnedDraft(userId, documentId, draftId);
    const extraction: LabExtractedResultDraft = {
      ...correction,
      confidence: {
        marker: existing.markerConfidence,
        value: existing.valueConfidence,
        unit: existing.unitConfidence,
        ...(existing.referenceIntervalConfidence === null
          ? {}
          : { referenceInterval: existing.referenceIntervalConfidence }),
      },
    };
    const normalized = buildLabResultDraft(extraction);
    if (!normalized.normalized) {
      throw new LabReviewServiceError(
        'LAB_REVIEW_INVALID_CORRECTION',
        'Corrected Lab result marker or unit is not supported yet',
      );
    }

    const updated = await this.store.updateOwnedDraftReview({
      userId,
      documentId,
      draftId,
      reviewState: 'corrected',
      sourceLabel: correction.sourceLabel,
      sourceValue: correction.sourceValue,
      sourceUnit: correction.sourceUnit,
      sourceReferenceText: correction.sourceReferenceText ?? null,
      referenceLow: correction.referenceInterval?.low ?? null,
      referenceHigh: correction.referenceInterval?.high ?? null,
      referenceUnit: correction.referenceInterval?.unit ?? null,
      normalizedMarkerId: normalized.normalized.markerId,
      normalizedValue: normalized.normalized.value,
      normalizedUnit: normalized.normalized.unit,
      semanticState: normalized.semanticState,
      now: this.now(),
    });
    if (!updated) return this.throwDraftNotFound();
    return updated;
  }

  async excludeDraft(
    userId: string,
    documentId: string,
    draftId: string,
  ): Promise<LabResultDraftRow> {
    await this.requireReviewDocument(userId, documentId);
    await this.requireOwnedDraft(userId, documentId, draftId);
    const updated = await this.store.updateOwnedDraftReview({
      userId,
      documentId,
      draftId,
      reviewState: 'excluded',
      now: this.now(),
    });
    if (!updated) return this.throwDraftNotFound();
    return updated;
  }

  async confirmDocument(
    userId: string,
    documentId: string,
    collectedAt: Date,
  ): Promise<LabDocumentRow> {
    await this.requireReviewDocument(userId, documentId);
    if (Number.isNaN(collectedAt.getTime())) {
      throw new LabReviewServiceError(
        'LAB_REVIEW_INVALID_CORRECTION',
        'Lab collection date is invalid',
      );
    }
    const drafts = await this.store.listOwnedDrafts(userId, documentId);
    if (drafts.some((draft) => draft.reviewState === 'unreviewed')) {
      throw new LabReviewServiceError(
        'LAB_REVIEW_INCOMPLETE',
        'Every extracted Lab result must be reviewed before confirmation',
      );
    }
    if (drafts.every((draft) => draft.reviewState === 'excluded')) {
      throw new LabReviewServiceError(
        'LAB_REVIEW_INCOMPLETE',
        'At least one reviewed Lab result must be included before confirmation',
      );
    }

    const confirmed = await this.store.confirmOwnedDocument({
      userId,
      documentId,
      collectedAt,
      now: this.now(),
    });
    if (!confirmed) {
      throw new LabReviewServiceError(
        'LAB_REVIEW_NOT_AVAILABLE',
        'Lab document is no longer available for confirmation',
      );
    }
    return confirmed;
  }

  private async requireReviewDocument(
    userId: string,
    documentId: string,
  ): Promise<LabDocumentRow> {
    const document = await this.store.getOwnedDocument(userId, documentId);
    if (!document) {
      throw new LabReviewServiceError(
        'LAB_REVIEW_DOCUMENT_NOT_FOUND',
        'Lab document was not found',
      );
    }
    if (document.status !== 'review_required') {
      throw new LabReviewServiceError(
        'LAB_REVIEW_NOT_AVAILABLE',
        'Lab document is not ready for review',
      );
    }
    return document;
  }

  private async requireOwnedDraft(
    userId: string,
    documentId: string,
    draftId: string,
  ): Promise<LabResultDraftRow> {
    const drafts = await this.store.listOwnedDrafts(userId, documentId);
    const draft = drafts.find((candidate) => candidate.id === draftId);
    if (!draft) return this.throwDraftNotFound();
    return draft;
  }

  private throwDraftNotFound(): never {
    throw new LabReviewServiceError(
      'LAB_REVIEW_DRAFT_NOT_FOUND',
      'Lab result draft was not found',
    );
  }
}
