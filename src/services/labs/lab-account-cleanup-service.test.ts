import { describe, expect, it, vi } from 'vitest';

import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { LabAccountCleanupService } from './lab-account-cleanup-service.js';

const objectKey = 'private/labs/v1/user/document/lab.jpg';

describe('LabAccountCleanupService', () => {
  it('does not require storage when the user has no Lab documents', async () => {
    const service = new LabAccountCleanupService({
      listOwnedObjectKeys: vi.fn(async () => []),
    });

    await expect(
      service.prepareAccountDeletion('user-1'),
    ).resolves.toBeUndefined();
  });

  it('fails closed when Lab objects exist but storage is unavailable', async () => {
    const service = new LabAccountCleanupService({
      listOwnedObjectKeys: vi.fn(async () => [
        { documentId: 'document-1', objectKey },
      ]),
    });

    await expect(
      service.prepareAccountDeletion('user-1'),
    ).rejects.toMatchObject({
      code: 'LAB_CLEANUP_STORAGE_UNAVAILABLE',
    });
  });

  it('deletes every private Labs object before account row deletion can continue', async () => {
    const deletePrivateObject = vi.fn(async () => undefined);
    const storage = {
      deletePrivateObject,
    } as unknown as PrivateObjectStorageProvider;
    const service = new LabAccountCleanupService(
      {
        listOwnedObjectKeys: vi.fn(async () => [
          { documentId: 'document-1', objectKey },
          {
            documentId: 'document-2',
            objectKey: 'private/labs/v1/user/document-2/lab.png',
          },
        ]),
      },
      storage,
    );

    await service.prepareAccountDeletion('user-1');

    expect(deletePrivateObject).toHaveBeenCalledTimes(2);
    expect(deletePrivateObject).toHaveBeenNthCalledWith(1, objectKey);
  });
});
