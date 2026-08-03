import type { RepositoryDb } from '../../db/repository.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../../modules/media-moderation/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import {
  decodeHeicImage,
  SocialMediaImageNormalizer,
} from '../../modules/social-media/index.js';
import { SocialMediaModerationRepository } from '../../repositories/social-media-moderation-repository.js';

import {
  SocialMediaModerationRecoveryService,
  type SocialMediaModerationRecoveryOptions,
} from './social-media-moderation-recovery-service.js';
import type { MediaOcrTextModerator } from './social-media-moderation-worker.js';
import {
  SocialMediaModerationWorker,
  type SocialMediaModerationWorkerOptions,
} from './social-media-moderation-worker.js';

export * from './provider-runner.js';
export * from './social-media-moderation-recovery-service.js';
export * from './social-media-moderation-worker.js';

export const createSocialMediaModerationWorker = (
  db: RepositoryDb,
  storage: PrivateObjectStorageProvider,
  classifierProvider: MediaClassifierProvider,
  ocrProvider: MediaOcrProvider,
  textModerator: MediaOcrTextModerator,
  options: SocialMediaModerationWorkerOptions = {},
): SocialMediaModerationWorker =>
  new SocialMediaModerationWorker(
    new SocialMediaModerationRepository(db),
    storage,
    new SocialMediaImageNormalizer(decodeHeicImage),
    classifierProvider,
    ocrProvider,
    textModerator,
    options,
  );

export const createSocialMediaModerationRecoveryService = (
  db: RepositoryDb,
  options: SocialMediaModerationRecoveryOptions = {},
): SocialMediaModerationRecoveryService =>
  new SocialMediaModerationRecoveryService(
    new SocialMediaModerationRepository(db),
    options,
  );
