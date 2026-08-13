import { randomUUID } from 'node:crypto';

import {
  buildPrivateLabDocumentObjectKey,
  type LabDocumentMediaType,
} from '../../modules/labs/index.js';
import type {
  PrivateObjectStorageProvider,
  SignedPrivateUpload,
} from '../../modules/object-storage/index.js';
import type { LabRepository } from '../../repositories/lab-repository.js';
import type { LabDocumentRow } from '../../schema/labs.js';

const LAB_UPLOAD_TTL_MS = 10 * 60 * 1000;
const MAX_LAB_DOCUMENT_BYTES = 25 * 1024 * 1024;
const MAX_FILE_NAME_LENGTH = 255;

const LAB_DOCUMENT_MEDIA_TYPES = new Set<LabDocumentMediaType>([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/heic',
]);

export const LAB_DOCUMENT_ERROR_CODES = [
  'LAB_DOCUMENT_INVALID_INPUT',
  'LAB_DOCUMENT_NOT_FOUND',
  'LAB_DOCUMENT_UPLOAD_EXPIRED',
  'LAB_DOCUMENT_OBJECT_MISSING',
  'LAB_DOCUMENT_OBJECT_MISMATCH',
  'LAB_DOCUMENT_STORAGE_UNAVAILABLE',
  'LAB_DOCUMENT_STALE_STATE',
] as const;

export type LabDocumentErrorCode = (typeof LAB_DOCUMENT_ERROR_CODES)[number];

export class LabDocumentServiceError extends Error {
  constructor(
    readonly code: LabDocumentErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'LabDocumentServiceError';
  }
}

export type LabDocumentStore = Pick<
  LabRepository,
  | 'createPendingDocument'
  | 'deletePendingDocument'
  | 'getOwnedDocument'
  | 'listOwnedDocuments'
  | 'markUploadedAndQueueExtraction'
>;

export type CreateLabDocumentUploadInput = {
  fileName: string;
  mediaType: LabDocumentMediaType;
  byteSize: number;
};

export type CreateLabDocumentUploadResult = {
  document: LabDocumentRow;
  upload: SignedPrivateUpload;
};

function validateCreateInput(input: CreateLabDocumentUploadInput): void {
  const fileName = input.fileName.trim();
  if (!fileName || fileName.length > MAX_FILE_NAME_LENGTH) {
    throw new LabDocumentServiceError(
      'LAB_DOCUMENT_INVALID_INPUT',
      'Lab document file name is invalid',
    );
  }
  if (!LAB_DOCUMENT_MEDIA_TYPES.has(input.mediaType)) {
    throw new LabDocumentServiceError(
      'LAB_DOCUMENT_INVALID_INPUT',
      'Lab document media type is unsupported',
    );
  }
  if (
    !Number.isSafeInteger(input.byteSize) ||
    input.byteSize < 1 ||
    input.byteSize > MAX_LAB_DOCUMENT_BYTES
  ) {
    throw new LabDocumentServiceError(
      'LAB_DOCUMENT_INVALID_INPUT',
      'Lab document byte size is invalid',
    );
  }
}

export class LabDocumentService {
  constructor(
    private readonly store: LabDocumentStore,
    private readonly storage: PrivateObjectStorageProvider,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async createUpload(
    userId: string,
    input: CreateLabDocumentUploadInput,
  ): Promise<CreateLabDocumentUploadResult> {
    validateCreateInput(input);
    const now = this.now();
    const documentId = randomUUID();
    const uploadExpiresAt = new Date(now.getTime() + LAB_UPLOAD_TTL_MS);
    const objectKey = buildPrivateLabDocumentObjectKey({
      userId,
      documentId,
      mediaType: input.mediaType,
    });
    const document = await this.store.createPendingDocument({
      id: documentId,
      userId,
      originalFileName: input.fileName.trim(),
      mediaType: input.mediaType,
      declaredByteSize: input.byteSize,
      objectKey,
      uploadExpiresAt,
      now,
    });

    try {
      const upload = await this.storage.createSignedPrivateUpload({
        objectKey,
        contentType: input.mediaType,
        contentLength: input.byteSize,
        expiresAt: uploadExpiresAt,
      });
      return { document, upload };
    } catch (error) {
      await this.store
        .deletePendingDocument(userId, documentId)
        .catch(() => null);
      throw new LabDocumentServiceError(
        'LAB_DOCUMENT_STORAGE_UNAVAILABLE',
        error instanceof Error
          ? `Lab document storage unavailable: ${error.message}`
          : 'Lab document storage unavailable',
      );
    }
  }

  async completeUpload(
    userId: string,
    documentId: string,
  ): Promise<LabDocumentRow> {
    const document = await this.store.getOwnedDocument(userId, documentId);
    if (!document) {
      throw new LabDocumentServiceError(
        'LAB_DOCUMENT_NOT_FOUND',
        'Lab document was not found',
      );
    }
    if (document.status !== 'pending_upload') {
      throw new LabDocumentServiceError(
        'LAB_DOCUMENT_STALE_STATE',
        'Lab document is not waiting for upload completion',
      );
    }

    const now = this.now();
    if (!document.uploadExpiresAt || document.uploadExpiresAt <= now) {
      await this.storage
        .deletePrivateObject(document.objectKey)
        .catch(() => undefined);
      await this.store
        .deletePendingDocument(userId, documentId)
        .catch(() => null);
      throw new LabDocumentServiceError(
        'LAB_DOCUMENT_UPLOAD_EXPIRED',
        'Lab document upload has expired',
      );
    }

    let metadata;
    try {
      metadata = await this.storage.headPrivateObject(document.objectKey);
    } catch (error) {
      throw new LabDocumentServiceError(
        'LAB_DOCUMENT_STORAGE_UNAVAILABLE',
        error instanceof Error
          ? `Lab document storage unavailable: ${error.message}`
          : 'Lab document storage unavailable',
      );
    }
    if (!metadata) {
      throw new LabDocumentServiceError(
        'LAB_DOCUMENT_OBJECT_MISSING',
        'Uploaded Lab document object was not found',
      );
    }
    if (
      metadata.contentType !== document.mediaType ||
      metadata.contentLength !== document.declaredByteSize
    ) {
      throw new LabDocumentServiceError(
        'LAB_DOCUMENT_OBJECT_MISMATCH',
        'Uploaded Lab document metadata does not match the declared source',
      );
    }

    const updated = await this.store.markUploadedAndQueueExtraction({
      userId,
      documentId,
      now,
    });
    if (!updated) {
      throw new LabDocumentServiceError(
        'LAB_DOCUMENT_STALE_STATE',
        'Lab document upload state changed before completion',
      );
    }
    return updated;
  }

  listDocuments(userId: string): Promise<LabDocumentRow[]> {
    return this.store.listOwnedDocuments(userId);
  }
}
