import Fastify, { type FastifyInstance } from 'fastify';

import { loadEnv, type AppConfig } from '../config/env.js';
import type { Database } from '../db/client.js';
import type { ManagedMediaDeliveryProvider } from '../modules/media-delivery/index.js';
import {
  createConfiguredStructuredModelClient,
  type StructuredModelClient,
} from '../modules/coach/agents/index.js';
import {
  createConfiguredContentModerationProvider,
  type ContentModerationProvider,
} from '../modules/content-moderation/index.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import {
  decodeHeicImage,
  SocialMediaImageValidator,
} from '../modules/social-media/index.js';
import { registerAuthDecorators } from '../plugins/auth.js';
import { registerCors } from '../plugins/cors.js';
import { registerDatabase } from '../plugins/database.js';
import { registerErrorHandling } from '../plugins/errors.js';
import { createFastifyLoggerOptions } from '../plugins/logger.js';
import { registerAuthRoutes } from '../routes/auth/index.js';
import { registerCoachRoutes } from '../routes/coach/index.js';
import { registerFoodRoutes } from '../routes/foods/index.js';
import { registerHealthRoutes } from '../routes/health.js';
import { registerSocialRoutes } from '../routes/social/index.js';
import { registerSocialReportRoutes } from '../routes/social/report-routes.js';
import { registerSyncRoutes } from '../routes/sync/index.js';
import type { PasswordResetDelivery } from '../services/auth/index.js';

export type CreateAppOptions = {
  config?: Partial<AppConfig>;
  db?: Database;
  modelClient?: StructuredModelClient;
  contentModerationProvider?: ContentModerationProvider;
  objectStorageProvider?: PrivateObjectStorageProvider;
  mediaDeliveryProvider?: ManagedMediaDeliveryProvider;
  socialMediaImageValidator?: SocialMediaImageValidator;
  passwordResetDelivery?: PasswordResetDelivery;
};

export const createApp = (options: CreateAppOptions = {}): FastifyInstance => {
  const config = options.config ?? loadEnv();
  const modelClient =
    options.modelClient ?? createConfiguredStructuredModelClient(config);
  const contentModerationProvider =
    options.contentModerationProvider ??
    createConfiguredContentModerationProvider(config);
  const socialMediaImageValidator =
    options.socialMediaImageValidator ??
    new SocialMediaImageValidator(decodeHeicImage);
  const app = Fastify({
    ...createFastifyLoggerOptions(config.LOG_LEVEL ?? 'info'),
    trustProxy: config.TRUST_PROXY ?? false,
  });

  app.decorate('config', config as AppConfig);
  if (options.db) {
    app.decorate('db', options.db);
  } else {
    registerDatabase(app, config as AppConfig);
  }
  registerCors(app, { allowlist: config.CORS_ALLOWLIST ?? [] });
  registerErrorHandling(app);
  registerAuthDecorators();
  registerHealthRoutes(app, config.APP_VERSION ?? 'unknown');
  registerAuthRoutes(app, {
    ...(options.passwordResetDelivery
      ? { passwordResetDelivery: options.passwordResetDelivery }
      : {}),
    ...(options.objectStorageProvider
      ? { objectStorageProvider: options.objectStorageProvider }
      : {}),
    ...(options.mediaDeliveryProvider
      ? { mediaDeliveryProvider: options.mediaDeliveryProvider }
      : {}),
  });
  registerCoachRoutes(app, modelClient ? { modelClient } : {});
  registerFoodRoutes(app);
  registerSocialRoutes(app, {
    ...(contentModerationProvider ? { contentModerationProvider } : {}),
    ...(options.objectStorageProvider
      ? { objectStorageProvider: options.objectStorageProvider }
      : {}),
    ...(options.mediaDeliveryProvider
      ? { mediaDeliveryProvider: options.mediaDeliveryProvider }
      : {}),
    socialMediaImageValidator,
  });
  registerSocialReportRoutes(app);
  registerSyncRoutes(app);

  return app;
};
