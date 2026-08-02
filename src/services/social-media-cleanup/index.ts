import type { RepositoryDb } from '../../db/repository.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { SocialMediaCleanupOperationRepository } from '../../repositories/social-media-cleanup-operation-repository.js';
import { SocialMediaCleanupRepository } from '../../repositories/social-media-cleanup-repository.js';

import {
  SocialMediaCleanupService,
  type SocialMediaCleanupOptions,
} from './social-media-cleanup-service.js';

export * from './one-shot-runner.js';
export * from './social-media-cleanup-service.js';

export const createSocialMediaCleanupService = (
  db: RepositoryDb,
  privateStorage?: PrivateObjectStorageProvider,
  delivery?: ManagedMediaDeliveryProvider,
  options?: SocialMediaCleanupOptions,
): SocialMediaCleanupService =>
  new SocialMediaCleanupService(
    new SocialMediaCleanupRepository(db),
    new SocialMediaCleanupOperationRepository(db),
    privateStorage,
    delivery,
    options,
  );
