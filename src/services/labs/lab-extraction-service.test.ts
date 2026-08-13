import { describe, expect, it, vi } from 'vitest';

import type { LabDocumentExtractionProvider } from '../../modules/labs/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type { LabDocumentRow } from '../../schema/labs.js';
import {
  LabExtractionService,
  type LabExtractionStore,
} from './lab-extraction-service.js';

const document = {
  id: '22222222-2222-4222-8222-222222222222',
  userId: '11111111-1111-4111-8111-111111111111',
  status: 'uploaded',
  objectKey:
    'private/labs/v1/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/source.pdf',
  mediaType: 'application/pdf',
  declaredByteSize: 4,
} as LabDocumentRow;

describe('LabExtractionService', () => {
  it('reads private bytes before calling the provider and persists only review drafts', async () => {
    const replaceDraftsAndRequireReview = vi.fn(async () => ({
      ...document,
      status: 'review_required',
    })) as LabExtractionStore['replaceDraftsAndRequireReview'];
    const store: LabExtractionStore = {
      getOwnedDocument: vi.fn(async () => document),
      transitionOwnedDocument: vi.fn(async () => ({
        ...document,
        status: 'processing',
      })),
      replaceDraftsAndRequireReview,
    };
    const storage = {
      getPrivateObject: vi.fn(async () => ({
        metadata: {
          objectKey: document.objectKey,
          contentType: 'application/pdf',
          contentLength: 4,
          etag: 'etag',
          createdAt: new Date('2026-08-13T00:00:00.000Z'),
        },
        body: Buffer.from('test'),
      })),
    } as unknown as PrivateObjectStorageProvider;
    const extract = vi.fn(async () => ({
      provider: 'test',
      pageCount: 1,
      results: [
        {
          sourceLabel: 'ALT',
          sourceValue: 42,
          sourceUnit: 'U/L',
          referenceInterval: {
            low: 0,
            high: 40,
            unit: 'U/L',
            source: 'laboratory_report' as const,
          },
          confidence: {
            marker: 0.99,
            value: 0.98,
            unit: 0.99,
            referenceInterval: 0.97,
          },
        },
      ],
    }));
    const provider: LabDocumentExtractionProvider = { extract };
    const service = new LabExtractionService(
      store,
      storage,
      provider,
      () => new Date('2026-08-13T00:00:00.000Z'),
    );

    await service.processUploadedDocument(document.userId, document.id);

    expect(extract).toHaveBeenCalledWith({
      documentId: document.id,
      mediaType: 'application/pdf',
      bytes: Buffer.from('test'),
    });
    expect(replaceDraftsAndRequireReview).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: document.userId,
        documentId: document.id,
        expectedStatus: 'processing',
        pageCount: 1,
        drafts: [
          expect.objectContaining({
            normalizedMarkerId: 'alanine_aminotransferase',
            normalizedValue: 42,
            normalizedUnit: 'U/L',
            semanticState: 'out_of_range',
          }),
        ],
      }),
    );
  });
});
