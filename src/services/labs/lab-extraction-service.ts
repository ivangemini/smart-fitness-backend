import {
  buildLabResultDraft,
  isValidLabFieldConfidence,
  type LabDocumentExtractionProvider,
  type LabDocumentMediaType,
} from '../../modules/labs/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type {
  LabRepository,
  PersistLabDraftInput,
} from '../../repositories/lab-repository.js';

const MAX_LAB_DOCUMENT_BYTES = 25 * 1024 * 1024;

export type LabExtractionStore = Pick<
  LabRepository,
  | 'getOwnedDocument'
  | 'replaceDraftsAndRequireReview'
  | 'transitionOwnedDocument'
>;

export class LabExtractionService {
  constructor(
    private readonly store: LabExtractionStore,
    private readonly storage: PrivateObjectStorageProvider,
    private readonly provider: LabDocumentExtractionProvider,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async processUploadedDocument(
    userId: string,
    documentId: string,
  ): Promise<void> {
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
      const source = await this.storage.getPrivateObject(
        document.objectKey,
        MAX_LAB_DOCUMENT_BYTES,
      );
      if (!source) throw new Error('Lab document source object is missing');
      if (
        source.metadata.contentType !== document.mediaType ||
        source.metadata.contentLength !== document.declaredByteSize
      ) {
        throw new Error(
          'Lab document source metadata changed after upload completion',
        );
      }

      const extracted = await this.provider.extract({
        documentId,
        mediaType: document.mediaType as LabDocumentMediaType,
        bytes: source.body,
      });
      const drafts: PersistLabDraftInput[] = extracted.results.map(
        (result, sourceIndex) => {
          if (!isValidLabFieldConfidence(result.confidence)) {
            throw new Error(
              'Lab extraction provider returned invalid confidence',
            );
          }
          const draft = buildLabResultDraft(result);
          return {
            sourceIndex,
            sourceLabel: result.sourceLabel,
            sourceValue: result.sourceValue,
            sourceUnit: result.sourceUnit,
            ...(result.sourceReferenceText === undefined
              ? {}
              : { sourceReferenceText: result.sourceReferenceText }),
            ...(result.referenceInterval?.low === undefined
              ? {}
              : { referenceLow: result.referenceInterval.low }),
            ...(result.referenceInterval?.high === undefined
              ? {}
              : { referenceHigh: result.referenceInterval.high }),
            ...(result.referenceInterval?.unit === undefined
              ? {}
              : { referenceUnit: result.referenceInterval.unit }),
            markerConfidence: result.confidence.marker,
            valueConfidence: result.confidence.value,
            unitConfidence: result.confidence.unit,
            ...(result.confidence.referenceInterval === undefined
              ? {}
              : {
                  referenceIntervalConfidence:
                    result.confidence.referenceInterval,
                }),
            ...(draft.normalized?.markerId === undefined
              ? {}
              : { normalizedMarkerId: draft.normalized.markerId }),
            ...(draft.normalized?.value === undefined
              ? {}
              : { normalizedValue: draft.normalized.value }),
            ...(draft.normalized?.unit === undefined
              ? {}
              : { normalizedUnit: draft.normalized.unit }),
            semanticState: draft.semanticState,
          };
        },
      );
      if (drafts.length === 0) {
        throw new Error('Lab extraction provider returned no result rows');
      }

      const persisted = await this.store.replaceDraftsAndRequireReview({
        userId,
        documentId,
        expectedStatus: 'processing',
        ...(extracted.pageCount === undefined
          ? {}
          : { pageCount: extracted.pageCount }),
        drafts,
        now: this.now(),
      });
      if (!persisted) {
        throw new Error(
          'Lab document state changed while extraction was running',
        );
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
