import type { RepositoryDb } from '../../db/repository.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import { SocialMediaImageDerivativeGenerator } from '../../modules/social-media/image-derivative-generator.js';
import { SocialMediaDeliveryRepository } from '../../repositories/social-media-delivery-repository.js';
import { createSocialMediaCleanupService } from '../social-media-cleanup/index.js';

import {
  SocialMediaDeliveryRecoveryService,
  type SocialMediaDeliveryRecoveryOptions,
} from './social-media-delivery-recovery-service.js';
import { SocialMediaDeliveryWorker } from './social-media-delivery-worker.js';

export * from './social-media-delivery-recovery-service.js';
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

export const createSocialMediaDeliveryRecoveryService = (
  db: RepositoryDb,
  delivery: ManagedMediaDeliveryProvider,
  options: SocialMediaDeliveryRecoveryOptions = {},
): SocialMediaDeliveryRecoveryService =>
  new SocialMediaDeliveryRecoveryService(
    new SocialMediaDeliveryRepository(db),
    delivery,
    options,
  );
