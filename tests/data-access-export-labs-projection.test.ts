import { describe, expect, it } from 'vitest';

import {
  DATA_ACCESS_EXPORT_LABS_PROJECTION_SCHEMA_VERSION,
  DATA_ACCESS_EXPORT_LABS_SURFACE_ID,
  projectDataAccessExportLabs,
} from '../src/privacy/data-access-export-labs-projection.js';

describe('Labs data access export projection', () => {
  it('preserves user-facing Lab facts without storage or processing internals', () => {
    const projection = projectDataAccessExportLabs({
      documents: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          status: 'confirmed',
          originalFileName: 'panel.jpg',
          mediaType: 'image/jpeg',
          declaredByteSize: 123_456,
          uploadedAt: new Date('2026-08-01T09:00:00.000Z'),
          collectedAt: new Date('2026-07-31T12:00:00.000Z'),
          pageCount: 1,
          failureCode: null,
          createdAt: new Date('2026-08-01T08:59:00.000Z'),
          updatedAt: new Date('2026-08-01T09:10:00.000Z'),
          confirmedAt: new Date('2026-08-01T09:10:00.000Z'),
        },
      ],
      drafts: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          documentId: '11111111-1111-4111-8111-111111111111',
          sourceIndex: 0,
          sourceLabel: 'Glucose',
          sourceValue: 5.1,
          sourceUnit: 'mmol/L',
          sourceReferenceText: '3.9-5.5 mmol/L',
          referenceLow: 3.9,
          referenceHigh: 5.5,
          referenceUnit: 'mmol/L',
          markerConfidence: 0.98,
          valueConfidence: 0.99,
          unitConfidence: 0.97,
          referenceIntervalConfidence: 0.95,
          normalizedMarkerId: 'glucose',
          normalizedValue: 5.1,
          normalizedUnit: 'mmol/L',
          semanticState: 'in_range',
          reviewState: 'accepted',
          createdAt: new Date('2026-08-01T09:02:00.000Z'),
          updatedAt: new Date('2026-08-01T09:05:00.000Z'),
        },
      ],
      results: [
        {
          id: '33333333-3333-4333-8333-333333333333',
          documentId: '11111111-1111-4111-8111-111111111111',
          markerId: 'glucose',
          value: 5.1,
          unit: 'mmol/L',
          sourceValue: 5.1,
          sourceUnit: 'mmol/L',
          referenceLow: 3.9,
          referenceHigh: 5.5,
          referenceUnit: 'mmol/L',
          semanticState: 'in_range',
          collectedAt: new Date('2026-07-31T12:00:00.000Z'),
          createdAt: new Date('2026-08-01T09:10:00.000Z'),
        },
      ],
    });

    expect(projection.schemaVersion).toBe(
      DATA_ACCESS_EXPORT_LABS_PROJECTION_SCHEMA_VERSION,
    );
    expect(projection.surfaceId).toBe(DATA_ACCESS_EXPORT_LABS_SURFACE_ID);
    expect(projection.documents[0]).toMatchObject({
      fileName: 'panel.jpg',
      mediaType: 'image/jpeg',
      byteSize: 123_456,
      collectedAt: '2026-07-31T12:00:00.000Z',
    });
    expect(projection.extractedResults[0]).toMatchObject({
      sourceLabel: 'Glucose',
      sourceValue: 5.1,
      sourceUnit: 'mmol/L',
      referenceLow: 3.9,
      referenceHigh: 5.5,
      normalizedMarkerId: 'glucose',
      normalizedValue: 5.1,
      normalizedUnit: 'mmol/L',
      reviewState: 'accepted',
      confidence: {
        marker: 0.98,
        value: 0.99,
        unit: 0.97,
        referenceInterval: 0.95,
      },
    });
    expect(projection.confirmedResults[0]).toMatchObject({
      markerId: 'glucose',
      value: 5.1,
      unit: 'mmol/L',
      semanticState: 'in_range',
    });

    const serialized = JSON.stringify(projection);
    expect(serialized).not.toContain('objectKey');
    expect(serialized).not.toContain('private/labs/v1/');
    expect(serialized).not.toContain('processingJobs');
  });
});
