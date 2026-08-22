import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { LabCleanupRepository } from '../../repositories/lab-cleanup-repository.js';
import {
  LabAccountCleanupError,
  LabAccountCleanupService,
} from '../labs/lab-account-cleanup-service.js';
import {
  createSocialMediaCleanupService,
  SocialMediaCleanupError,
} from '../social-media-cleanup/index.js';

export type AccountDeletionCleanupOptions = {
  objectStorageProvider?: PrivateObjectStorageProvider;
  labObjectStorageProvider?: PrivateObjectStorageProvider;
  mediaDeliveryProvider?: ManagedMediaDeliveryProvider;
};

export const createAccountDeletionCleanup = (
  db: Database,
  options: AccountDeletionCleanupOptions = {},
) => {
  const socialCleanup = createSocialMediaCleanupService(
    db,
    options.objectStorageProvider,
    options.mediaDeliveryProvider,
  );
  const labCleanup = new LabAccountCleanupService(
    new LabCleanupRepository(db),
    options.labObjectStorageProvider,
  );

  return async (userId: string): Promise<void> => {
    try {
      await socialCleanup.prepareAccountDeletion(userId);
    } catch (error) {
      if (error instanceof SocialMediaCleanupError) {
        throw new AppError(
          error.code === 'SOCIAL_MEDIA_CLEANUP_STALE_STATE' ? 409 : 503,
          error.code,
          'Managed media cleanup blocked account deletion',
        );
      }
      throw error;
    }

    try {
      await labCleanup.prepareAccountDeletion(userId);
    } catch (error) {
      if (error instanceof LabAccountCleanupError) {
        throw new AppError(
          503,
          error.code,
          'Private Labs cleanup blocked account deletion',
        );
      }
      throw error;
    }
  };
};
