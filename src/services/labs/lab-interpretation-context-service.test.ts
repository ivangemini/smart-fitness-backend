import { describe, expect, it, vi } from 'vitest';

import type { LabDocumentRow, LabResultRow } from '../../schema/labs.js';
import {
  LabInterpretationContextService,
  LabInterpretationContextServiceError,
} from './lab-interpretation-context-service.js';

const document = (
  id: string,
  collectedAt: string,
  status = 'confirmed',
): LabDocumentRow =>
  ({
    id,
    userId: 'owner',
    status,
    collectedAt: new Date(collectedAt),
    createdAt: new Date(collectedAt),
  }) as unknown as LabDocumentRow;

const result = (
  documentId: string,
  markerId: string,
  collectedAt: string,
): LabResultRow =>
  ({
    id: `${documentId}-${markerId}`,
    userId: 'owner',
    documentId,
    sourceDraftId: `${documentId}-${markerId}-draft`,
    markerId,
    value: 5,
    unit: 'mmol/L',
    sourceValue: 5,
    sourceUnit: 'mmol/L',
    referenceLow: 1,
    referenceHigh: 10,
    referenceUnit: 'mmol/L',
    semanticState: 'in_range',
    collectedAt: new Date(collectedAt),
    createdAt: new Date(collectedAt),
  }) as unknown as LabResultRow;

describe('LabInterpretationContextService', () => {
  it('builds minimum confirmed structured context and selects the nearest previous panel', async () => {
    const current = document('current', '2026-08-01T12:00:00.000Z');
    const previous = document('previous', '2026-07-01T12:00:00.000Z');
    const older = document('older', '2026-05-01T12:00:00.000Z');
    const listDocumentResults = vi.fn(
      async ({ documentId }: { documentId: string }) => [
        result(
          documentId,
          'glucose',
          `${documentId === 'current' ? '2026-08-01' : '2026-07-01'}T12:00:00.000Z`,
        ),
      ],
    );
    const compare = vi.fn(async () => ({
      previousDocumentId: 'previous',
      currentDocumentId: 'current',
      previousCollectedAt: previous.collectedAt,
      currentCollectedAt: current.collectedAt,
      items: [{ markerId: 'glucose', state: 'stable' }],
    }));
    const service = new LabInterpretationContextService({
      documents: {
        getOwnedDocument: vi.fn(async () => current),
        listOwnedDocuments: vi.fn(async () => [older, current, previous]),
      } as never,
      reads: { listDocumentResults } as never,
      comparison: { compare } as never,
    });

    const context = await service.build({
      userId: 'owner',
      documentId: 'current',
    });

    expect(context.scope).toBe('confirmed_structured_facts_only');
    expect(context.current.documentId).toBe('current');
    expect(context.previous?.documentId).toBe('previous');
    expect(context.previous?.collectedAt).toBe('2026-07-01T12:00:00.000Z');
    expect(context.comparison).toEqual([
      { markerId: 'glucose', state: 'stable' },
    ]);
    expect(context.guardrails).toEqual({
      classificationIsNotDiagnosis: true,
      comparisonIsNotHealthOutcome: true,
      treatmentMutationAllowed: false,
      rawDocumentIncluded: false,
    });
    expect(JSON.stringify(context)).not.toContain('sourceDraftId');
    expect(JSON.stringify(context)).not.toContain('objectKey');
    expect(listDocumentResults).toHaveBeenCalledWith({
      userId: 'owner',
      documentId: 'current',
      limit: 201,
    });
    expect(compare).toHaveBeenCalledWith({
      userId: 'owner',
      previousDocumentId: 'previous',
      currentDocumentId: 'current',
    });
  });

  it('does not fabricate a previous panel when none exists', async () => {
    const current = document('current', '2026-08-01T12:00:00.000Z');
    const service = new LabInterpretationContextService({
      documents: {
        getOwnedDocument: vi.fn(async () => current),
        listOwnedDocuments: vi.fn(async () => [current]),
      } as never,
      reads: {
        listDocumentResults: vi.fn(async () => [
          result('current', 'glucose', '2026-08-01T12:00:00.000Z'),
        ]),
      } as never,
      comparison: { compare: vi.fn() } as never,
    });

    const context = await service.build({
      userId: 'owner',
      documentId: 'current',
    });

    expect(context.previous).toBeNull();
    expect(context.comparison).toEqual([]);
  });

  it('fails before result reads when the owned document is not confirmed', async () => {
    const listDocumentResults = vi.fn();
    const service = new LabInterpretationContextService({
      documents: {
        getOwnedDocument: vi.fn(async () =>
          document('draft', '2026-08-01T12:00:00.000Z', 'review_required'),
        ),
        listOwnedDocuments: vi.fn(),
      } as never,
      reads: { listDocumentResults } as never,
      comparison: { compare: vi.fn() } as never,
    });

    await expect(
      service.build({ userId: 'owner', documentId: 'draft' }),
    ).rejects.toMatchObject({
      code: 'LAB_INTERPRETATION_NOT_AVAILABLE',
    } satisfies Partial<LabInterpretationContextServiceError>);
    expect(listDocumentResults).not.toHaveBeenCalled();
  });

  it('rejects empty and oversized confirmed result contexts', async () => {
    const current = document('current', '2026-08-01T12:00:00.000Z');
    const makeService = (rows: LabResultRow[]) =>
      new LabInterpretationContextService({
        documents: {
          getOwnedDocument: vi.fn(async () => current),
          listOwnedDocuments: vi.fn(async () => [current]),
        } as never,
        reads: { listDocumentResults: vi.fn(async () => rows) } as never,
        comparison: { compare: vi.fn() } as never,
      });

    await expect(
      makeService([]).build({ userId: 'owner', documentId: 'current' }),
    ).rejects.toMatchObject({ code: 'LAB_INTERPRETATION_NOT_AVAILABLE' });

    const tooMany = Array.from({ length: 201 }, (_, index) =>
      result('current', `marker-${index}`, '2026-08-01T12:00:00.000Z'),
    );
    await expect(
      makeService(tooMany).build({ userId: 'owner', documentId: 'current' }),
    ).rejects.toMatchObject({ code: 'LAB_INTERPRETATION_NOT_AVAILABLE' });
  });
});
