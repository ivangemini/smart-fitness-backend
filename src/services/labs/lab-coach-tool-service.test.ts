import { describe, expect, it, vi } from 'vitest';

import { LabCoachToolService } from './lab-coach-tool-service.js';

const row = (
  markerId: string,
  semanticState: string,
  collectedAt = '2026-08-01T12:00:00.000Z',
) =>
  ({
    id: `${markerId}-id`,
    userId: 'owner',
    documentId: 'document',
    sourceDraftId: `${markerId}-draft`,
    markerId,
    value: 5,
    unit: 'mmol/L',
    sourceValue: 5,
    sourceUnit: 'mmol/L',
    referenceLow: 1,
    referenceHigh: 10,
    referenceUnit: 'mmol/L',
    semanticState,
    collectedAt: new Date(collectedAt),
    createdAt: new Date(collectedAt),
  }) as never;

describe('LabCoachToolService', () => {
  it('returns bounded latest confirmed facts without source-document internals', async () => {
    const listLatestMarkers = vi.fn(async () => [row('glucose', 'in_range')]);
    const service = new LabCoachToolService({
      reads: { listLatestMarkers, listMarkerHistory: vi.fn() } as never,
      comparison: { compare: vi.fn() } as never,
    });

    const output = await service.getLabResults({ userId: 'owner', limit: 999 });

    expect(listLatestMarkers).toHaveBeenCalledWith('owner', 100);
    expect(output.results[0]).toEqual({
      markerId: 'glucose',
      value: 5,
      unit: 'mmol/L',
      referenceInterval: { low: 1, high: 10, unit: 'mmol/L' },
      semanticState: 'in_range',
      collectedAt: '2026-08-01T12:00:00.000Z',
    });
    expect(JSON.stringify(output)).not.toContain('document');
    expect(JSON.stringify(output)).not.toContain('sourceDraftId');
  });

  it('filters unknown and in-range markers from the abnormal tool', async () => {
    const listLatestMarkers = vi.fn(async () => [
      row('a', 'unknown'),
      row('b', 'in_range'),
      row('c', 'borderline'),
      row('d', 'out_of_range'),
      row('e', 'significantly_out_of_range'),
    ]);
    const service = new LabCoachToolService({
      reads: { listLatestMarkers, listMarkerHistory: vi.fn() } as never,
      comparison: { compare: vi.fn() } as never,
    });

    const output = await service.getAbnormalBiomarkers({ userId: 'owner' });

    expect(output.results.map((entry) => entry.markerId)).toEqual([
      'c',
      'd',
      'e',
    ]);
  });

  it('keeps biomarker history owner scoped and bounded', async () => {
    const listMarkerHistory = vi.fn(async () => [row('glucose', 'in_range')]);
    const service = new LabCoachToolService({
      reads: { listLatestMarkers: vi.fn(), listMarkerHistory } as never,
      comparison: { compare: vi.fn() } as never,
    });

    await service.getBiomarkerHistory({
      userId: 'owner',
      markerId: 'glucose',
      limit: 500,
    });

    expect(listMarkerHistory).toHaveBeenCalledWith({
      userId: 'owner',
      markerId: 'glucose',
      limit: 200,
    });
  });

  it('delegates panel ownership and chronological validation to comparison service', async () => {
    const compare = vi.fn(async () => ({
      previousDocumentId: 'previous',
      currentDocumentId: 'current',
      previousCollectedAt: new Date('2026-07-01T12:00:00.000Z'),
      currentCollectedAt: new Date('2026-08-01T12:00:00.000Z'),
      items: [
        {
          markerId: 'glucose',
          state: 'classification_improved',
          previous: {
            markerId: 'glucose',
            value: 12,
            unit: 'mmol/L',
            semanticState: 'out_of_range',
            referenceLow: 1,
            referenceHigh: 10,
            referenceUnit: 'mmol/L',
            collectedAt: new Date('2026-07-01T12:00:00.000Z'),
          },
          current: {
            markerId: 'glucose',
            value: 5,
            unit: 'mmol/L',
            semanticState: 'in_range',
            referenceLow: 1,
            referenceHigh: 10,
            referenceUnit: 'mmol/L',
            collectedAt: new Date('2026-08-01T12:00:00.000Z'),
          },
        },
      ],
    }));
    const service = new LabCoachToolService({
      reads: {
        listLatestMarkers: vi.fn(),
        listMarkerHistory: vi.fn(),
      } as never,
      comparison: { compare } as never,
    });

    const output = await service.compareLabPanels({
      userId: 'owner',
      previousDocumentId: 'previous',
      currentDocumentId: 'current',
    });

    expect(compare).toHaveBeenCalledWith({
      userId: 'owner',
      previousDocumentId: 'previous',
      currentDocumentId: 'current',
    });
    expect(output.items[0]?.state).toBe('classification_improved');
  });
});
