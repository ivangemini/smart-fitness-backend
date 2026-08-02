import type { RepositoryDb } from '../../db/repository.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { SocialMediaCleanupRepository } from '../../repositories/social-media-cleanup-repository.js';

import { SocialMediaCleanupService } from './social-media-cleanup-service.js';

export * from './social-media-cleanup-service.js';

export const createSocialMediaCleanupService = (
  db: RepositoryDb,
  privateStorage?: PrivateObjectStorageProvider,
  delivery?: ManagedMediaDeliveryProvider,
): SocialMediaCleanupService =>
  new SocialMediaCleanupService(
    new SocialMediaCleanupRepository(db),
    privateStorage,
    delivery,
  );
