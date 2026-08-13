import {
  assertPrivateLabDocumentObjectKey,
  type PrivateObjectStorageProvider,
} from '../../modules/object-storage/index.js';
import type { LabCleanupRepository } from '../../repositories/lab-cleanup-repository.js';

export class LabAccountCleanupError extends Error {
  constructor(
    readonly code:
      'LAB_CLEANUP_STORAGE_UNAVAILABLE' | 'LAB_CLEANUP_OBJECT_DELETE_FAILED',
    message: string,
  ) {
    super(message);
    this.name = 'LabAccountCleanupError';
  }
}

export class LabAccountCleanupService {
  constructor(
    private readonly repository: Pick<
      LabCleanupRepository,
      'listOwnedObjectKeys'
    >,
    private readonly storage?: PrivateObjectStorageProvider,
  ) {}

  async prepareAccountDeletion(userId: string): Promise<void> {
    const objects = await this.repository.listOwnedObjectKeys(userId);
    if (objects.length === 0) return;
    if (!this.storage) {
      throw new LabAccountCleanupError(
        'LAB_CLEANUP_STORAGE_UNAVAILABLE',
        'Private Labs storage is required to delete account data',
      );
    }

    for (const object of objects) {
      assertPrivateLabDocumentObjectKey(object.objectKey);
      try {
        await this.storage.deletePrivateObject(object.objectKey);
      } catch {
        throw new LabAccountCleanupError(
          'LAB_CLEANUP_OBJECT_DELETE_FAILED',
          `Failed to delete private Lab object for document ${object.documentId}`,
        );
      }
    }
  }
}
