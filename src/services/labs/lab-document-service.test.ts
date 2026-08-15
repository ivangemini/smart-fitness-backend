import { describe, expect, it, vi } from 'vitest';

import type {
  PrivateObjectStorageProvider,
} from '../../modules/object-storage/index.js';
import type { LabDocumentRow } from '../../schema/labs.js';
import {
  LabDocumentService,
  type LabDocumentStore,
} from './lab-document-service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const DOCUMENT_ID = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-08-15T09:00:00.000Z');

const pendingDocument = {
  id: DOCUMENT_ID,
  userId: USER_ID,
  status: 'pending_upload',
  originalFileName: 'panel.pdf',
  mediaType: 'application/pdf',
  declaredByteSize: 4,
  objectKey: `private/labs/v1/${USER_ID}/${DOCUMENT_ID}/source.pdf`,
  uploadExpiresAt: new Date('2026-08-15T09:10:00.000Z'),
  uploadedAt: null,
  collectedAt: null,
  pageCount: null,
  failureCode: null,
  createdAt: NOW,
  updatedAt: NOW,
  confirmedAt: null,
} as LabDocumentRow;

const createStore = (): LabDocumentStore => ({
  createPendingDocument: vi.fn(async (input) => ({
    ...pendingDocument,
    id: input.id,
    objectKey: input.objectKey,
    uploadExpiresAt: input.uploadExpiresAt,
  })),
  deletePendingDocument: vi.fn(async () => pendingDocument),
  getOwnedDocument: vi.fn(async () => pendingDocument),
  listOwnedDocuments: vi.fn(async () => []),
  markUploadedAndQueueExtraction: vi.fn(async () => ({
    ...pendingDocument,
    status: 'uploaded',
    uploadedAt: NOW,
    uploadExpiresAt: null,
  })),
});

describe('LabDocumentService provider diagnostics', () => {
  it('does not expose signed-upload provider diagnostics', async () => {
    const store = createStore();
    const storage = {
      createSignedPrivateUpload: vi.fn(async () => {
        throw new Error('s3://private-secret-bucket internal endpoint timeout');
      }),
    } as unknown as PrivateObjectStorageProvider;
    const service = new LabDocumentService(store, storage, () => NOW);

    await expect(
      service.createUpload(USER_ID, {
        fileName: 'panel.pdf',
        mediaType: 'application/pdf',
        byteSize: 4,
      }),
    ).rejects.toMatchObject({
      code: 'LAB_DOCUMENT_STORAGE_UNAVAILABLE',
      message: 'Lab document storage unavailable',
    });

    expect(store.deletePendingDocument).toHaveBeenCalledWith(
      USER_ID,
      expect.any(String),
    );
  });

  it('does not expose object-head provider diagnostics', async () => {
    const store = createStore();
    const storage = {
      headPrivateObject: vi.fn(async () => {
        throw new Error(
          'https://internal-storage.example/bucket credential error',
        );
      }),
    } as unknown as PrivateObjectStorageProvider;
    const service = new LabDocumentService(store, storage, () => NOW);

    await expect(
      service.completeUpload(USER_ID, DOCUMENT_ID),
    ).rejects.toMatchObject({
      code: 'LAB_DOCUMENT_STORAGE_UNAVAILABLE',
      message: 'Lab document storage unavailable',
    });
  });
});
