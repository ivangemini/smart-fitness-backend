import {
  buildLabResultDraft,
  isValidLabFieldConfidence,
  type LabDocumentExtractionProvider,
  type LabDocumentMediaType,
} from '../../modules/labs/index.js';
import type {
  LabRepository,
  PersistLabDraftInput,
} from '../../repositories/lab-repository.js';

export type LabExtractionStore = Pick<
  LabRepository,
  'getOwnedDocument' | 'replaceDraftsAndRequireReview' | 'transitionOwnedDocument'
>;

export class LabExtractionService {
  constructor(
    private readonly store: LabExtractionStore,
    private readonly provider: LabDocumentExtractionProvider,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async processUploadedDocument(userId: string, documentId: string): Promise<void> {
    const document = await this.store.getOwnedDocument(userId, documentId);
    if (!document || document.status !== 'uploaded') return;

    const startedAt = this.now();
    const processing = await this.store.transitionOwnedDocument({
      userId,
      documentId,
      from: 'uploaded',
      to: 'processing',
      now: startedAt,
    });
    if (!processing) return;

    try {
      const extracted = await this.provider.extract({
        documentId,
        objectKey: document.objectKey,
        mediaType: document.mediaType as LabDocumentMediaType,
      });
      const drafts: PersistLabDraftInput[] = extracted.results.map((result, sourceIndex) => {
        if (!isValidLabFieldConfidence(result.confidence)) {
          throw new Error('Lab extraction provider returned invalid confidence');
        }
        const draft = buildLabResultDraft(result);
        return {
          sourceIndex,
          sourceLabel: result.sourceLabel,
          sourceValue: result.sourceValue,
          sourceUnit: result.sourceUnit,
          sourceReferenceText: result.sourceReferenceText,
          referenceLow: result.referenceInterval?.low,
          referenceHigh: result.referenceInterval?.high,
          referenceUnit: result.referenceInterval?.unit,
          markerConfidence: result.confidence.marker,
          valueConfidence: result.confidence.value,
          unitConfidence: result.confidence.unit,
          referenceIntervalConfidence: result.confidence.referenceInterval,
          normalizedMarkerId: draft.normalized?.markerId,
          normalizedValue: draft.normalized?.value,
          normalizedUnit: draft.normalized?.unit,
          semanticState: draft.semanticState,
        };
      });

      const persisted = await this.store.replaceDraftsAndRequireReview({
        userId,
        documentId,
        expectedStatus: 'processing',
        pageCount: extracted.pageCount,
        drafts,
        now: this.now(),
      });
      if (!persisted) {
        throw new Error('Lab document state changed while extraction was running');
      }
    } catch (error) {
      await this.store
        .transitionOwnedDocument({
          userId,
          documentId,
          from: 'processing',
          to: 'failed',
          failureCode: 'extraction_failed',
          now: this.now(),
        })
        .catch(() => null);
      throw error;
    }
  }
}
