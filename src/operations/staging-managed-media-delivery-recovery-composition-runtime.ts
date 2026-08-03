import type { ProviderRuntime } from '../app/provider-runtime.js';
import { createProviderRuntime } from '../app/provider-runtime.js';
import type { AppConfig } from '../config/env.js';
import { loadEnv } from '../config/env.js';
import { createDatabase, type Database } from '../db/client.js';
import type { RepositoryDb } from '../db/repository.js';
import {
  ContentModerationOrchestrator,
  createConfiguredContentModerationProvider,
} from '../modules/content-moderation/index.js';
import type { ManagedMediaDeliveryProvider } from '../modules/media-delivery/index.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../modules/media-moderation/index.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import { SocialMediaImageValidator } from '../modules/social-media/image-validator.js';
import { SocialMediaModerationRepository } from '../repositories/social-media-moderation-repository.js';
import {
  createSocialMediaDeliveryRecoveryService,
  createSocialMediaDeliveryWorker,
  type SocialMediaDeliveryRecoveryService,
  type SocialMediaDeliveryWorker,
} from '../services/social-media-delivery/index.js';
import {
  createSocialMediaModerationRecoveryService,
  createSocialMediaModerationWorker,
  type MediaOcrTextModerator,
  type SocialMediaModerationRecoveryService,
  type SocialMediaModerationWorker,
  type SocialMediaModerationWorkerOptions,
} from '../services/social-media-moderation/index.js';
import {
  createStagingManagedMediaDeliveryOperationalAdapter,
  type StagingManagedMediaDeliveryOperationalAdapter,
  type StagingManagedMediaDeliveryOperationalAdapterOptions,
} from './staging-managed-media-delivery-operational-adapter.js';
import {
  createStagingManagedMediaDeliveryRecoveryPreparationService,
  type StagingManagedMediaDeliveryPreparationAdapter,
} from './staging-managed-media-delivery-recovery-preparation.js';
import {
  createStagingManagedMediaModerationOperationalAdapter,
  type StagingManagedMediaModerationOperationalAdapter,
  type StagingManagedMediaModerationOperationalAdapterOptions,
} from './staging-managed-media-moderation-operational-adapter.js';
import {
  StagingManagedMediaModerationRecoveryPreparationService,
  type StagingManagedMediaModerationPreparationAdapter,
} from './staging-managed-media-moderation-recovery-preparation.js';
import {
  createStagingManagedMediaOperationalAdapter,
  type StagingManagedMediaOperationalAdapterOptions,
} from './staging-managed-media-operational-adapter.js';
import type { StagingManagedMediaSmokeAdapter } from './staging-managed-media-smoke-contracts.js';
import {
  runStagingSmoke,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

const providerCapabilityKeys = [
  'managedAvatars',
  'workoutPostImages',
  'mediaModeration',
  'immutableMediaDelivery',
  'passwordReset',
] as const;

type DatabaseResources = ReturnType<typeof createDatabase>;
type ModerationWorkerPort = Pick<
  SocialMediaModerationWorker,
  'processOwnedAsset'
>;
type ModerationRecoveryPort = Pick<
  SocialMediaModerationRecoveryService,
  'recoverExpiredOwnedAsset'
>;
type DeliveryWorkerPort = Pick<SocialMediaDeliveryWorker, 'processOwnedAsset'>;
type DeliveryRecoveryPort = Pick<
  SocialMediaDeliveryRecoveryService,
  'recoverExpiredOwnedAsset'
>;

export type StagingManagedMediaDeliveryRecoveryCompositionRuntime = {
  privateObjectStorageReady: true;
  moderationProvidersReady: true;
  immutableDeliveryReady: true;
  publicCapabilitiesDisabled: true;
  createUploadAdapter(
    syntheticOwnerId: string,
  ): StagingManagedMediaSmokeAdapter;
  createModerationAdapter(
    syntheticOwnerId: string,
  ): StagingManagedMediaModerationOperationalAdapter;
  createDeliveryAdapter(
    syntheticOwnerId: string,
  ): StagingManagedMediaDeliveryOperationalAdapter;
};

export type StagingManagedMediaDeliveryRecoveryCompositionRuntimeResources = {
  runtime: StagingManagedMediaDeliveryRecoveryCompositionRuntime;
  close(): Promise<void>;
};

export type StagingManagedMediaDeliveryRecoveryCompositionRuntimeDependencies =
  {
    loadConfig(env: NodeJS.ProcessEnv): AppConfig;
    createProviderRuntime(config: AppConfig): ProviderRuntime;
    verifyCapabilitiesDisabled(plan: StagingSmokePlan): Promise<boolean>;
    createDatabase(databaseUrl: string): DatabaseResources;
    createImageValidator(): SocialMediaImageValidator;
    createTextModerator(config: AppConfig, db: Database): MediaOcrTextModerator;
    createModerationWorker(input: {
      db: RepositoryDb;
      storage: PrivateObjectStorageProvider;
      classifierProvider: MediaClassifierProvider;
      ocrProvider: MediaOcrProvider;
      textModerator: MediaOcrTextModerator;
      options: SocialMediaModerationWorkerOptions;
    }): ModerationWorkerPort;
    createModerationRecovery(db: RepositoryDb): ModerationRecoveryPort;
    createModerationPreparation(
      db: RepositoryDb,
    ): StagingManagedMediaModerationPreparationAdapter;
    createDeliveryWorker(input: {
      db: RepositoryDb;
      storage: PrivateObjectStorageProvider;
      delivery: ManagedMediaDeliveryProvider;
    }): DeliveryWorkerPort;
    createDeliveryPreparation(input: {
      db: RepositoryDb;
    }): StagingManagedMediaDeliveryPreparationAdapter;
    createDeliveryRecovery(input: {
      db: RepositoryDb;
      delivery: ManagedMediaDeliveryProvider;
    }): DeliveryRecoveryPort;
    createUploadAdapter(
      options: StagingManagedMediaOperationalAdapterOptions,
    ): StagingManagedMediaSmokeAdapter;
    createModerationAdapter(
      options: StagingManagedMediaModerationOperationalAdapterOptions,
    ): StagingManagedMediaModerationOperationalAdapter;
    createDeliveryAdapter(
      options: StagingManagedMediaDeliveryOperationalAdapterOptions,
    ): StagingManagedMediaDeliveryOperationalAdapter;
  };

const capabilityOnlyPlan = (plan: StagingSmokePlan): StagingSmokePlan => {
  const capabilityStep = plan.steps.find(
    (step) => step.verification === 'capabilities_disabled',
  );
  if (!capabilityStep) {
    throw new Error('Staging capability verification step is missing');
  }
  return {
    ...plan,
    maxSteps: 1,
    steps: [capabilityStep],
  };
};

const verifyReleasedCapabilitiesDisabled = async (
  plan: StagingSmokePlan,
): Promise<boolean> => {
  const checkPlan = capabilityOnlyPlan(plan);
  const evidence = await runStagingSmoke({
    plan: checkPlan,
    confirmation: stagingSmokeConfirmation(checkPlan),
  });
  return evidence.outcome === 'passed' && evidence.capabilitiesRemainedDisabled;
};

const createTextModerator = (
  config: AppConfig,
  db: Database,
): MediaOcrTextModerator => {
  const provider = createConfiguredContentModerationProvider(config);
  return new ContentModerationOrchestrator(db, {
    enforcementEnabled: config.SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED,
    maxAttempts: config.SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS,
    ...(provider ? { provider } : {}),
  });
};

const defaultDependencies: StagingManagedMediaDeliveryRecoveryCompositionRuntimeDependencies =
  {
    loadConfig: (env) => loadEnv(env),
    createProviderRuntime: (config) => createProviderRuntime(config),
    verifyCapabilitiesDisabled: verifyReleasedCapabilitiesDisabled,
    createDatabase: (databaseUrl) => createDatabase(databaseUrl),
    createImageValidator: () => new SocialMediaImageValidator(),
    createTextModerator,
    createModerationWorker: ({
      db,
      storage,
      classifierProvider,
      ocrProvider,
      textModerator,
      options,
    }) =>
      createSocialMediaModerationWorker(
        db,
        storage,
        classifierProvider,
        ocrProvider,
        textModerator,
        options,
      ),
    createModerationRecovery: (db) =>
      createSocialMediaModerationRecoveryService(db),
    createModerationPreparation: (db) =>
      new StagingManagedMediaModerationRecoveryPreparationService(
        new SocialMediaModerationRepository(db),
      ),
    createDeliveryWorker: ({ db, storage, delivery }) =>
      createSocialMediaDeliveryWorker(db, storage, delivery),
    createDeliveryPreparation: ({ db }) =>
      createStagingManagedMediaDeliveryRecoveryPreparationService(db),
    createDeliveryRecovery: ({ db, delivery }) =>
      createSocialMediaDeliveryRecoveryService(db, delivery),
    createUploadAdapter: (options) =>
      createStagingManagedMediaOperationalAdapter(options),
    createModerationAdapter: (options) =>
      createStagingManagedMediaModerationOperationalAdapter(options),
    createDeliveryAdapter: (options) =>
      createStagingManagedMediaDeliveryOperationalAdapter(options),
  };

const localCapabilitiesDisabled = (runtime: ProviderRuntime): boolean =>
  providerCapabilityKeys.every(
    (key) => runtime.capabilities[key].enabled === false,
  );

const configuredCompositionReady = (runtime: ProviderRuntime): boolean => {
  const storage = runtime.configurationSummary.privateObjectStorage;
  const classifier = runtime.configurationSummary.mediaClassifier;
  const ocr = runtime.configurationSummary.ocr;
  const delivery = runtime.configurationSummary.immutableMediaDelivery;
  return (
    storage.configured &&
    storage.ready &&
    storage.enabled === false &&
    runtime.objectStorageProvider !== undefined &&
    classifier.configured &&
    classifier.ready &&
    classifier.enabled === false &&
    ocr.configured &&
    ocr.ready &&
    ocr.enabled === false &&
    delivery.configured &&
    delivery.ready &&
    delivery.enabled === false &&
    runtime.mediaDeliveryProvider !== undefined
  );
};

export const createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources =
  async (
    plan: StagingSmokePlan,
    env: NodeJS.ProcessEnv,
    dependencies: StagingManagedMediaDeliveryRecoveryCompositionRuntimeDependencies = defaultDependencies,
  ): Promise<StagingManagedMediaDeliveryRecoveryCompositionRuntimeResources> => {
    const config = dependencies.loadConfig(env);
    if (
      config.NODE_ENV !== 'production' ||
      config.PRIVATE_OBJECT_STORAGE_PROVIDER !== 's3_compatible' ||
      config.IMMUTABLE_MEDIA_DELIVERY_PROVIDER !== 's3_compatible' ||
      config.SOCIAL_MEDIA_UPLOADS_ENABLED ||
      config.PASSWORD_RESET_DELIVERY_ENABLED
    ) {
      throw new Error(
        'Staging managed-media delivery recovery composition runtime is not ready',
      );
    }

    const providerRuntime = dependencies.createProviderRuntime(config);
    if (
      !configuredCompositionReady(providerRuntime) ||
      !localCapabilitiesDisabled(providerRuntime) ||
      !(await dependencies.verifyCapabilitiesDisabled(plan))
    ) {
      throw new Error(
        'Staging managed-media delivery recovery composition runtime is not ready',
      );
    }

    const database = dependencies.createDatabase(config.DATABASE_URL);
    try {
      const storage = providerRuntime.objectStorageProvider!;
      const delivery = providerRuntime.mediaDeliveryProvider!;
      const imageValidator = dependencies.createImageValidator();
      const textModerator = dependencies.createTextModerator(
        config,
        database.db,
      );
      const moderationWorker = dependencies.createModerationWorker({
        db: database.db,
        storage,
        classifierProvider: providerRuntime.mediaClassifierProvider,
        ocrProvider: providerRuntime.mediaOcrProvider,
        textModerator,
        options: {
          maxProviderAttempts: Math.min(
            config.MEDIA_CLASSIFIER_MAX_ATTEMPTS,
            config.MEDIA_OCR_MAX_ATTEMPTS,
          ),
          providerTimeoutMs: Math.min(
            config.MEDIA_CLASSIFIER_TIMEOUT_MS,
            config.MEDIA_OCR_TIMEOUT_MS,
          ),
        },
      });
      const moderationRecovery = dependencies.createModerationRecovery(
        database.db,
      );
      const moderationPreparation = dependencies.createModerationPreparation(
        database.db,
      );
      const deliveryWorker = dependencies.createDeliveryWorker({
        db: database.db,
        storage,
        delivery,
      });
      const deliveryPreparation = dependencies.createDeliveryPreparation({
        db: database.db,
      });
      const deliveryRecovery = dependencies.createDeliveryRecovery({
        db: database.db,
        delivery,
      });
      const verifyCapabilitiesDisabled = (): Promise<boolean> =>
        dependencies.verifyCapabilitiesDisabled(plan);

      return {
        runtime: {
          privateObjectStorageReady: true,
          moderationProvidersReady: true,
          immutableDeliveryReady: true,
          publicCapabilitiesDisabled: true,
          createUploadAdapter: (syntheticOwnerId) =>
            dependencies.createUploadAdapter({
              executionMode: 'staging_pre_enablement',
              db: database.db,
              syntheticOwnerId,
              storage,
              imageValidator,
              delivery,
              verifyCapabilitiesDisabled,
            }),
          createModerationAdapter: (syntheticOwnerId) =>
            dependencies.createModerationAdapter({
              executionMode: 'staging_pre_enablement',
              db: database.db,
              syntheticOwnerId,
              worker: moderationWorker,
              recovery: moderationRecovery,
              preparation: moderationPreparation,
              verifyCapabilitiesDisabled,
            }),
          createDeliveryAdapter: (syntheticOwnerId) =>
            dependencies.createDeliveryAdapter({
              executionMode: 'staging_pre_enablement',
              db: database.db,
              syntheticOwnerId,
              worker: deliveryWorker,
              preparation: deliveryPreparation,
              recovery: deliveryRecovery,
              verifyCapabilitiesDisabled,
            }),
        },
        close: () => database.pool.end(),
      };
    } catch (error) {
      await database.pool.end();
      throw error;
    }
  };
