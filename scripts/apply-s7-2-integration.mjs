import { readFileSync, writeFileSync } from 'node:fs';

const replaceOnce = (path, expected, replacement, label) => {
  const source = readFileSync(path, 'utf8');
  if (!source.includes(expected)) {
    throw new Error(`${label}: expected source was not found in ${path}`);
  }
  writeFileSync(path, source.replace(expected, replacement));
};

replaceOnce(
  'src/config/env.ts',
  `    SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS: z.coerce
      .number()
      .int()
      .min(1)
      .max(3)
      .default(2),
    TRUST_PROXY:`,
  `    SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS: z.coerce
      .number()
      .int()
      .min(1)
      .max(3)
      .default(2),
    SOCIAL_MEDIA_UPLOADS_ENABLED: z.preprocess(
      (value: unknown) => parseBoolean(value),
      z.boolean().default(false),
    ),
    TRUST_PROXY:`,
  'media upload feature flag',
);

replaceOnce(
  'src/app/createApp.ts',
  `import {
  createConfiguredContentModerationProvider,
  type ContentModerationProvider,
} from '../modules/content-moderation/index.js';`,
  `import {
  createConfiguredContentModerationProvider,
  type ContentModerationProvider,
} from '../modules/content-moderation/index.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import {
  decodeHeicImage,
  SocialMediaImageValidator,
} from '../modules/social-media/index.js';`,
  'createApp media imports',
);
replaceOnce(
  'src/app/createApp.ts',
  `  contentModerationProvider?: ContentModerationProvider;
  passwordResetDelivery?: PasswordResetDelivery;`,
  `  contentModerationProvider?: ContentModerationProvider;
  objectStorageProvider?: PrivateObjectStorageProvider;
  socialMediaImageValidator?: SocialMediaImageValidator;
  passwordResetDelivery?: PasswordResetDelivery;`,
  'createApp media options',
);
replaceOnce(
  'src/app/createApp.ts',
  `  const contentModerationProvider =
    options.contentModerationProvider ??
    createConfiguredContentModerationProvider(config);
  const app = Fastify({`,
  `  const contentModerationProvider =
    options.contentModerationProvider ??
    createConfiguredContentModerationProvider(config);
  const socialMediaImageValidator =
    options.socialMediaImageValidator ??
    new SocialMediaImageValidator(decodeHeicImage);
  const app = Fastify({`,
  'createApp validator construction',
);
replaceOnce(
  'src/app/createApp.ts',
  `  registerSocialRoutes(app, {
    ...(contentModerationProvider ? { contentModerationProvider } : {}),
  });`,
  `  registerSocialRoutes(app, {
    ...(contentModerationProvider ? { contentModerationProvider } : {}),
    ...(options.objectStorageProvider
      ? { objectStorageProvider: options.objectStorageProvider }
      : {}),
    socialMediaImageValidator,
  });`,
  'createApp social media route dependencies',
);

replaceOnce(
  'src/routes/social/index.ts',
  `import type { ContentModerationProvider } from '../../modules/content-moderation/index.js';
import { requireAuth } from '../../plugins/auth.js';`,
  `import type { ContentModerationProvider } from '../../modules/content-moderation/index.js';
import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import type { SocialMediaImageValidator } from '../../modules/social-media/index.js';
import { requireAuth } from '../../plugins/auth.js';`,
  'social route media imports',
);
replaceOnce(
  'src/routes/social/index.ts',
  `import { registerSocialNotificationRoutes } from './notification-routes.js';`,
  `import { registerSocialMediaRoutes } from './media-routes.js';
import { registerSocialNotificationRoutes } from './notification-routes.js';`,
  'social media route import',
);
replaceOnce(
  'src/routes/social/index.ts',
  `export type SocialRouteOptions = {
  contentModerationProvider?: ContentModerationProvider;
};`,
  `export type SocialRouteOptions = {
  contentModerationProvider?: ContentModerationProvider;
  objectStorageProvider?: PrivateObjectStorageProvider;
  socialMediaImageValidator?: SocialMediaImageValidator;
};`,
  'social media route options',
);
replaceOnce(
  'src/routes/social/index.ts',
  `  registerSocialNotificationRoutes(app);
  registerSocialWorkoutPostRoutes(app, {`,
  `  registerSocialMediaRoutes(app, {
    uploadsEnabled: config.SOCIAL_MEDIA_UPLOADS_ENABLED === true,
    ...(options.objectStorageProvider
      ? { objectStorageProvider: options.objectStorageProvider }
      : {}),
    ...(options.socialMediaImageValidator
      ? { imageValidator: options.socialMediaImageValidator }
      : {}),
  });
  registerSocialNotificationRoutes(app);
  registerSocialWorkoutPostRoutes(app, {`,
  'social media route registration',
);

replaceOnce(
  'src/services/social-write-rate-limit/social-write-rate-limit-service.ts',
  `  'report_create',
] as const;`,
  `  'report_create',
  'media_upload_create',
  'media_upload_complete',
] as const;`,
  'media rate limit actions',
);
replaceOnce(
  'src/services/social-write-rate-limit/social-write-rate-limit-service.ts',
  `  report_create: [
    { policyKey: 'report_create_10m', limit: 10, windowSeconds: 600 },
    { policyKey: 'report_create_day', limit: 50, windowSeconds: 86400 },
  ],
};`,
  `  report_create: [
    { policyKey: 'report_create_10m', limit: 10, windowSeconds: 600 },
    { policyKey: 'report_create_day', limit: 50, windowSeconds: 86400 },
  ],
  media_upload_create: [
    { policyKey: 'media_upload_create_10m', limit: 5, windowSeconds: 600 },
    { policyKey: 'media_upload_create_day', limit: 20, windowSeconds: 86400 },
  ],
  media_upload_complete: [
    { policyKey: 'media_upload_complete_10m', limit: 10, windowSeconds: 600 },
    { policyKey: 'media_upload_complete_day', limit: 40, windowSeconds: 86400 },
  ],
};`,
  'media rate limit policies',
);

replaceOnce(
  '.github/workflows/ci.yml',
  `          tests/social-media-assets-migration.test.ts
          --maxWorkers=1 --no-file-parallelism`,
  `          tests/social-media-assets-migration.test.ts
          tests/social-media-private-quarantine-migration.test.ts
          --maxWorkers=1 --no-file-parallelism`,
  'private quarantine migration CI',
);
replaceOnce(
  '.github/workflows/ci.yml',
  `          tests/social-content-moderation-surfaces.test.ts
          --maxWorkers=1 --no-file-parallelism`,
  `          tests/social-content-moderation-surfaces.test.ts
          tests/social-media-upload-api.test.ts
          --maxWorkers=1 --no-file-parallelism`,
  'media upload API CI',
);
