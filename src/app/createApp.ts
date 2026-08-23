import Fastify, { type FastifyInstance } from 'fastify';

import { loadEnv, type AppConfig } from '../config/env.js';
import {
  readLabProcessingConfig,
  type LabProcessingConfig,
} from '../config/labs-processing-env.js';
import type { Database } from '../db/client.js';
import {
  createConfiguredStructuredModelClient,
  type StructuredModelClient,
} from '../modules/coach/agents/index.js';
import {
  createConfiguredContentModerationProvider,
  type ContentModerationProvider,
} from '../modules/content-moderation/index.js';
import type { LabDocumentExtractionProvider } from '../modules/labs/index.js';
import type { ManagedMediaDeliveryProvider } from '../modules/media-delivery/index.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../modules/media-moderation/index.js';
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
import { registerAdminControlWriteRoutes } from '../routes/admin/control-write-routes.js';
import { registerAdminDeliverySyncWriteRoutes } from '../routes/admin/delivery-sync-write-routes.js';
import { registerAdminRoutes } from '../routes/admin/index.js';
import { registerAdminKnowledgeWriteRoutes } from '../routes/admin/knowledge-write-routes.js';
import { registerAdminModerationWriteRoutes } from '../routes/admin/moderation-write-routes.js';
import { registerAdminPrivacyWriteRoutes } from '../routes/admin/privacy-write-routes.js';
import { registerAuthRoutes } from '../routes/auth/index.js';
import { registerCapabilityRoutes } from '../routes/capabilities.js';
import { registerCoachRoutes } from '../routes/coach/index.js';
import { registerCoachQuestionRoutes } from '../routes/coach/questions.js';
import { registerFoodRoutes } from '../routes/foods/index.js';
import { registerHealthRoutes } from '../routes/health.js';
import { registerKnowledgeRoutes } from '../routes/knowledge/index.js';
import { registerLabComparisonRoutes } from '../routes/labs/comparison-routes.js';
import { registerLabInterpretationRoutes } from '../routes/labs/interpretation-routes.js';
import { registerLabRoutes } from '../routes/labs/index.js';
import { registerLabLifecycleRoutes } from '../routes/labs/lifecycle-routes.js';
import {
  registerDataAccessExportDeliveryRoutes,
  type DataAccessExportDeliveryRuntimeApi,
} from '../routes/privacy/data-access-export-delivery-routes.js';
import {
  registerDataAccessExportRoutes,
  type DataAccessExportRouteOptions,
} from '../routes/privacy/data-access-export-routes.js';
import { registerPushRoutes } from '../routes/push/index.js';
import { registerSocialRoutes } from '../routes/social/index.js';
import { registerSocialReportRoutes } from '../routes/social/report-routes.js';
import { registerSyncRoutes } from '../routes/sync/index.js';
import { registerTrainerCollaborationRoutes } from '../routes/trainer-collaboration.js';
import type { PasswordResetDelivery } from '../services/auth/index.js';
import type { LabInterpretationExecutionProvider } from '../services/labs/index.js';
import { createConfiguredLabExtractionProvider } from './lab-extraction-runtime.js';
import { createConfiguredLabInterpretationProvider } from './lab-interpretation-runtime.js';
import { createProviderRuntime } from './provider-runtime.js';

export type CreateAppOptions = {
  config?: Partial<AppConfig>;
  db?: Database;
  modelClient?: StructuredModelClient;
  contentModerationProvider?: ContentModerationProvider;
  objectStorageProvider?: PrivateObjectStorageProvider;
  labObjectStorageProvider?: PrivateObjectStorageProvider;
  labProcessingConfig?: LabProcessingConfig;
  labExtractionProvider?: LabDocumentExtractionProvider;
  labProcessingAvailable?: boolean;
  labInterpretationProvider?: LabInterpretationExecutionProvider;
  mediaDeliveryProvider?: ManagedMediaDeliveryProvider;
  mediaClassifierProvider?: MediaClassifierProvider;
  mediaOcrProvider?: MediaOcrProvider;
  socialMediaImageValidator?: SocialMediaImageValidator;
  passwordResetDelivery?: PasswordResetDelivery;
  dataAccessExportRoutes?: DataAccessExportRouteOptions;
  dataAccessExportDeliveryRuntime?: DataAccessExportDeliveryRuntimeApi;
};

export const createApp = (options: CreateAppOptions = {}): FastifyInstance => {
  const config = options.config ?? loadEnv();
  if (
    config.NODE_ENV === 'production' &&
    config.DATA_ACCESS_EXPORT_DELIVERY_ENABLED
  ) {
    throw new Error(
      'DATA_ACCESS_EXPORT_DELIVERY_ENABLED is blocked in production',
    );
  }
  if (
    config.NODE_ENV === 'production' &&
    options.dataAccessExportRoutes?.convergePreparedExport
  ) {
    throw new Error(
      'dataAccessExportRoutes.convergePreparedExport is blocked in production',
    );
  }
  if (
    config.DATA_ACCESS_EXPORT_DELIVERY_ENABLED &&
    !options.dataAccessExportDeliveryRuntime
  ) {
    throw new Error(
      'DATA_ACCESS_EXPORT_DELIVERY_ENABLED requires dataAccessExportDeliveryRuntime',
    );
  }

  const modelClient =
    options.modelClient ?? createConfiguredStructuredModelClient(config);
  const labInterpretationProvider = createConfiguredLabInterpretationProvider({
    config,
    ...(modelClient ? { modelClient } : {}),
    ...(options.labInterpretationProvider
      ? { providerOverride: options.labInterpretationProvider }
      : {}),
  });
  const contentModerationProvider =
    options.contentModerationProvider ??
    createConfiguredContentModerationProvider(config);
  const providerRuntime = createProviderRuntime(config, {
    ...(options.objectStorageProvider
      ? { objectStorageProvider: options.objectStorageProvider }
      : {}),
    ...(options.mediaDeliveryProvider
      ? { mediaDeliveryProvider: options.mediaDeliveryProvider }
      : {}),
    ...(options.mediaClassifierProvider
      ? { mediaClassifierProvider: options.mediaClassifierProvider }
      : {}),
    ...(options.mediaOcrProvider
      ? { mediaOcrProvider: options.mediaOcrProvider }
      : {}),
    ...(options.passwordResetDelivery
      ? { passwordResetDelivery: options.passwordResetDelivery }
      : {}),
  });

  const labProcessingConfig =
    options.labProcessingConfig ??
    readLabProcessingConfig(options.config ? {} : process.env);
  const labExtractionProvider = createConfiguredLabExtractionProvider({
    config: labProcessingConfig,
    ...(options.labExtractionProvider
      ? { providerOverride: options.labExtractionProvider }
      : {}),
  });
  const labObjectStorageProvider =
    options.labObjectStorageProvider ??
    (labProcessingConfig.LAB_PROCESSING_ENABLED
      ? providerRuntime.objectStorageProvider
      : undefined);
  if (labProcessingConfig.LAB_PROCESSING_ENABLED && !labObjectStorageProvider) {
    throw new Error(
      'LAB_PROCESSING_ENABLED requires configured private object storage',
    );
  }
  const labProcessingAvailable =
    options.labProcessingAvailable ??
    (labProcessingConfig.LAB_PROCESSING_ENABLED &&
      labObjectStorageProvider !== undefined &&
      labExtractionProvider !== undefined);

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
  registerCapabilityRoutes(app, providerRuntime.capabilities);
  registerAuthRoutes(app, {
    passwordResetDelivery: providerRuntime.passwordResetDelivery,
    ...(providerRuntime.objectStorageProvider
      ? { objectStorageProvider: providerRuntime.objectStorageProvider }
      : {}),
    ...(labObjectStorageProvider ? { labObjectStorageProvider } : {}),
    ...(providerRuntime.mediaDeliveryProvider
      ? { mediaDeliveryProvider: providerRuntime.mediaDeliveryProvider }
      : {}),
  });
  registerAdminRoutes(app);
  registerAdminControlWriteRoutes(app);
  registerAdminModerationWriteRoutes(app);
  registerAdminDeliverySyncWriteRoutes(app);
  registerAdminPrivacyWriteRoutes(app, {
    ...(providerRuntime.objectStorageProvider
      ? { objectStorageProvider: providerRuntime.objectStorageProvider }
      : {}),
    ...(labObjectStorageProvider ? { labObjectStorageProvider } : {}),
    ...(providerRuntime.mediaDeliveryProvider
      ? { mediaDeliveryProvider: providerRuntime.mediaDeliveryProvider }
      : {}),
  });
  registerAdminKnowledgeWriteRoutes(app);
  if (options.dataAccessExportRoutes) {
    registerDataAccessExportRoutes(app, options.dataAccessExportRoutes);
  }
  if (
    config.DATA_ACCESS_EXPORT_DELIVERY_ENABLED &&
    options.dataAccessExportDeliveryRuntime
  ) {
    registerDataAccessExportDeliveryRoutes(
      app,
      options.dataAccessExportDeliveryRuntime,
    );
  }
  registerCoachQuestionRoutes(app, modelClient ? { modelClient } : {});
  registerCoachRoutes(app, modelClient ? { modelClient } : {});
  registerFoodRoutes(app);
  registerKnowledgeRoutes(app);
  registerLabRoutes(app, {
    ...(labObjectStorageProvider
      ? { objectStorageProvider: labObjectStorageProvider }
      : {}),
    processingAvailable: labProcessingAvailable,
  });
  registerLabComparisonRoutes(app);
  registerLabLifecycleRoutes(app, {
    processingAvailable: labProcessingAvailable,
  });
  registerLabInterpretationRoutes(app, {
    ...(labInterpretationProvider
      ? { provider: labInterpretationProvider }
      : {}),
  });
  registerPushRoutes(app);
  registerSocialRoutes(app, {
    ...(contentModerationProvider ? { contentModerationProvider } : {}),
    ...(providerRuntime.objectStorageProvider
      ? { objectStorageProvider: providerRuntime.objectStorageProvider }
      : {}),
    ...(providerRuntime.mediaDeliveryProvider
      ? { mediaDeliveryProvider: providerRuntime.mediaDeliveryProvider }
      : {}),
    socialMediaImageValidator,
  });
  registerSocialReportRoutes(app);
  registerTrainerCollaborationRoutes(app);
  registerSyncRoutes(app);

  return app;
};
