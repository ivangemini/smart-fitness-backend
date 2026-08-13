import {
  compareConfirmedLabPanels,
  type LabPanelComparisonItem,
  type LabPanelResultSnapshot,
  type LabResultSemanticState,
} from '../../modules/labs/index.js';
import type { LabReadRepository } from '../../repositories/lab-read-repository.js';
import type { LabRepository } from '../../repositories/lab-repository.js';
import type { LabResultRow } from '../../schema/labs.js';

export type LabPanelComparisonStore = {
  documents: Pick<LabRepository, 'getOwnedDocument'>;
  reads: Pick<LabReadRepository, 'listDocumentResults'>;
};

export class LabPanelComparisonServiceError extends Error {
  constructor(
    readonly code: 'LAB_PANEL_NOT_AVAILABLE' | 'LAB_PANEL_ORDER_INVALID',
    message: string,
  ) {
    super(message);
    this.name = 'LabPanelComparisonServiceError';
  }
}

const toSnapshot = (row: LabResultRow): LabPanelResultSnapshot => ({
  markerId: row.markerId,
  value: row.value,
  unit: row.unit,
  semanticState: row.semanticState as LabResultSemanticState,
  referenceLow: row.referenceLow,
  referenceHigh: row.referenceHigh,
  referenceUnit: row.referenceUnit,
  collectedAt: row.collectedAt,
});

export type LabPanelComparison = {
  previousDocumentId: string;
  currentDocumentId: string;
  previousCollectedAt: Date;
  currentCollectedAt: Date;
  items: LabPanelComparisonItem[];
};

export class LabPanelComparisonService {
  constructor(private readonly store: LabPanelComparisonStore) {}

  async compare(input: {
    userId: string;
    previousDocumentId: string;
    currentDocumentId: string;
  }): Promise<LabPanelComparison> {
    if (input.previousDocumentId === input.currentDocumentId) {
      throw new LabPanelComparisonServiceError(
        'LAB_PANEL_ORDER_INVALID',
        'Two distinct confirmed Lab documents are required for comparison',
      );
    }

    const [previousDocument, currentDocument] = await Promise.all([
      this.store.documents.getOwnedDocument(
        input.userId,
        input.previousDocumentId,
      ),
      this.store.documents.getOwnedDocument(
        input.userId,
        input.currentDocumentId,
      ),
    ]);
    if (
      !previousDocument ||
      !currentDocument ||
      previousDocument.status !== 'confirmed' ||
      currentDocument.status !== 'confirmed' ||
      !previousDocument.collectedAt ||
      !currentDocument.collectedAt
    ) {
      throw new LabPanelComparisonServiceError(
        'LAB_PANEL_NOT_AVAILABLE',
        'Confirmed Lab panel comparison is unavailable',
      );
    }
    if (
      previousDocument.collectedAt.getTime() >=
      currentDocument.collectedAt.getTime()
    ) {
      throw new LabPanelComparisonServiceError(
        'LAB_PANEL_ORDER_INVALID',
        'Previous Lab panel must have an earlier collection time',
      );
    }

    const [previousResults, currentResults] = await Promise.all([
      this.store.reads.listDocumentResults({
        userId: input.userId,
        documentId: input.previousDocumentId,
      }),
      this.store.reads.listDocumentResults({
        userId: input.userId,
        documentId: input.currentDocumentId,
      }),
    ]);

    return {
      previousDocumentId: previousDocument.id,
      currentDocumentId: currentDocument.id,
      previousCollectedAt: previousDocument.collectedAt,
      currentCollectedAt: currentDocument.collectedAt,
      items: compareConfirmedLabPanels({
        previous: previousResults.map(toSnapshot),
        current: currentResults.map(toSnapshot),
      }),
    };
  }
}
