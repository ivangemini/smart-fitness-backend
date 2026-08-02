import type { RepositoryDb } from '../../db/repository.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { SocialMediaImageDerivativeGenerator } from '../../modules/social-media/image-derivative-generator.js';
import { SocialMediaDeliveryRepository } from '../../repositories/social-media-delivery-repository.js';
import { createSocialMediaCleanupService } from '../social-media-cleanup/index.js';

import { SocialMediaDeliveryWorker } from './social-media-delivery-worker.js';

export * from './social-media-delivery-worker.js';

export const createSocialMediaDeliveryWorker = (
  db: RepositoryDb,
  privateStorage: PrivateObjectStorageProvider,
  delivery: ManagedMediaDeliveryProvider,
): SocialMediaDeliveryWorker =>
  new SocialMediaDeliveryWorker(
    new SocialMediaDeliveryRepository(db),
    privateStorage,
    delivery,
    new SocialMediaImageDerivativeGenerator(),
    createSocialMediaCleanupService(db, privateStorage, delivery),
  );
