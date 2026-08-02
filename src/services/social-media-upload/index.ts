import type { RepositoryDb } from '../../db/repository.js';
import type { ManagedMediaDeliveryProvider } from '../../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type { SocialMediaImageValidator } from '../../modules/social-media/image-validator.js';
import { SocialMediaUploadRepository } from '../../repositories/social-media-upload-repository.js';
import { createSocialMediaCleanupService } from '../social-media-cleanup/index.js';

import { SocialMediaUploadService } from './social-media-upload-service.js';

export * from './owner-dto.js';
export * from './social-media-upload-service.js';

export const createSocialMediaUploadService = (
  db: RepositoryDb,
  storage: PrivateObjectStorageProvider,
  imageValidator: SocialMediaImageValidator,
  enabled: boolean,
  delivery?: ManagedMediaDeliveryProvider,
): SocialMediaUploadService =>
  new SocialMediaUploadService(
    new SocialMediaUploadRepository(db),
    storage,
    imageValidator,
    enabled,
    createSocialMediaCleanupService(db, storage, delivery),
  );
