import { describe, expect, it, vi } from 'vitest';

import {
  LabPanelComparisonService,
  LabPanelComparisonServiceError,
} from './lab-panel-comparison-service.js';

const confirmedDocument = (id: string, collectedAt: string) =>
  ({
    id,
    status: 'confirmed',
    collectedAt: new Date(collectedAt),
  }) as never;

const result = (documentId: string, markerId: string, semanticState: string, value: number) =>
  ({
    id: `${documentId}-${markerId}`,
    userId: 'owner',
    documentId,
    sourceDraftId: `${documentId}-${markerId}-draft`,
    markerId,
    value,
    unit: 'mmol/L',
    sourceValue: value,
    sourceUnit: 'mmol/L',
    referenceLow: 1,
    referenceHigh: 10,
    referenceUnit: 'mmol/L',
    semanticState,
    collectedAt: new Date('2026-08-02T12:00:00.000Z'),
    createdAt: new Date('2026-08-02T13:00:00.000Z'),
  }) as never;

describe('LabPanelComparisonService', () => {
  it('compares only confirmed owner-scoped panels in chronological order', async () => {
    const getOwnedDocument = vi.fn(async (_userId: string, documentId: string) =>
      documentId === 'previous'
        ? confirmedDocument('previous', '2026-07-01T12:00:00.000Z')
        : confirmedDocument('current', '2026-08-01T12:00:00.000Z'),
    );
    const listDocumentResults = vi.fn(async ({ documentId }: { documentId: string }) =>
      documentId === 'previous'
        ? [result('previous', 'glucose', 'out_of_range', 12)]
        : [result('current', 'glucose', 'in_range', 5)],
    );
    const service = new LabPanelComparisonService({
      documents: { getOwnedDocument } as never,
      reads: { listDocumentResults } as never,
    });

    const comparison = await service.compare({
      userId: 'owner',
      previousDocumentId: 'previous',
      currentDocumentId: 'current',
    });

    expect(comparison.items).toHaveLength(1);
    expect(comparison.items[0]).toMatchObject({
      markerId: 'glucose',
      state: 'classification_improved',
    });
    expect(listDocumentResults).toHaveBeenCalledTimes(2);
  });

  it('does not read results when either owned confirmed document is unavailable', async () => {
    const listDocumentResults = vi.fn();
    const service = new LabPanelComparisonService({
      documents: {
        getOwnedDocument: vi.fn(async (_userId: string, documentId: string) =>
          documentId === 'previous'
            ? confirmedDocument('previous', '2026-07-01T12:00:00.000Z')
            : null,
        ),
      } as never,
      reads: { listDocumentResults } as never,
    });

    await expect(
      service.compare({
        userId: 'owner',
        previousDocumentId: 'previous',
        currentDocumentId: 'not-owned',
      }),
    ).rejects.toMatchObject<Partial<LabPanelComparisonServiceError>>({
      code: 'LAB_PANEL_NOT_AVAILABLE',
    });
    expect(listDocumentResults).not.toHaveBeenCalled();
  });

  it('rejects reversed panel order before reading results', async () => {
    const listDocumentResults = vi.fn();
    const service = new LabPanelComparisonService({
      documents: {
        getOwnedDocument: vi.fn(async (_userId: string, documentId: string) =>
          documentId === 'previous'
            ? confirmedDocument('previous', '2026-08-02T12:00:00.000Z')
            : confirmedDocument('current', '2026-08-01T12:00:00.000Z'),
        ),
      } as never,
      reads: { listDocumentResults } as never,
    });

    await expect(
      service.compare({
        userId: 'owner',
        previousDocumentId: 'previous',
        currentDocumentId: 'current',
      }),
    ).rejects.toMatchObject<Partial<LabPanelComparisonServiceError>>({
      code: 'LAB_PANEL_ORDER_INVALID',
    });
    expect(listDocumentResults).not.toHaveBeenCalled();
  });
});
