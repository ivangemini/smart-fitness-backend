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
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../modules/media-moderation/index.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import { SocialMediaImageValidator } from '../modules/social-media/image-validator.js';
import { SocialMediaModerationRepository } from '../repositories/social-media-moderation-repository.js';
import {
  createSocialMediaModerationRecoveryService,
  createSocialMediaModerationWorker,
  type MediaOcrTextModerator,
  type SocialMediaModerationRecoveryService,
  type SocialMediaModerationWorker,
  type SocialMediaModerationWorkerOptions,
} from '../services/social-media-moderation/index.js';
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

export type StagingManagedMediaModerationRuntime = {
  privateObjectStorageReady: true;
  moderationProvidersReady: true;
  publicCapabilitiesDisabled: true;
  createUploadAdapter(
    syntheticOwnerId: string,
  ): StagingManagedMediaSmokeAdapter;
  createAdapter(
    syntheticOwnerId: string,
  ): StagingManagedMediaModerationOperationalAdapter;
};

export type StagingManagedMediaModerationRuntimeResources = {
  runtime: StagingManagedMediaModerationRuntime;
  close(): Promise<void>;
};

export type StagingManagedMediaModerationRuntimeBindingDependencies = {
  loadConfig(env: NodeJS.ProcessEnv): AppConfig;
  createProviderRuntime(config: AppConfig): ProviderRuntime;
  verifyCapabilitiesDisabled(plan: StagingSmokePlan): Promise<boolean>;
  createDatabase(databaseUrl: string): DatabaseResources;
  createImageValidator(): SocialMediaImageValidator;
  createTextModerator(config: AppConfig, db: Database): MediaOcrTextModerator;
  createWorker(input: {
    db: RepositoryDb;
    storage: PrivateObjectStorageProvider;
    classifierProvider: MediaClassifierProvider;
    ocrProvider: MediaOcrProvider;
    textModerator: MediaOcrTextModerator;
    options: SocialMediaModerationWorkerOptions;
  }): ModerationWorkerPort;
  createRecovery(db: RepositoryDb): ModerationRecoveryPort;
  createPreparation(
    db: RepositoryDb,
  ): StagingManagedMediaModerationPreparationAdapter;
  createUploadAdapter(
    options: StagingManagedMediaOperationalAdapterOptions,
  ): StagingManagedMediaSmokeAdapter;
  createAdapter(
    options: StagingManagedMediaModerationOperationalAdapterOptions,
  ): StagingManagedMediaModerationOperationalAdapter;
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

const defaultDependencies: StagingManagedMediaModerationRuntimeBindingDependencies =
  {
    loadConfig: (env) => loadEnv(env),
    createProviderRuntime: (config) => createProviderRuntime(config),
    verifyCapabilitiesDisabled: verifyReleasedCapabilitiesDisabled,
    createDatabase: (databaseUrl) => createDatabase(databaseUrl),
    createImageValidator: () => new SocialMediaImageValidator(),
    createTextModerator,
    createWorker: ({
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
    createRecovery: (db) => createSocialMediaModerationRecoveryService(db),
    createPreparation: (db) =>
      new StagingManagedMediaModerationRecoveryPreparationService(
        new SocialMediaModerationRepository(db),
      ),
    createUploadAdapter: (options) =>
      createStagingManagedMediaOperationalAdapter(options),
    createAdapter: (options) =>
      createStagingManagedMediaModerationOperationalAdapter(options),
  };

const localCapabilitiesDisabled = (runtime: ProviderRuntime): boolean =>
  providerCapabilityKeys.every(
    (key) => runtime.capabilities[key].enabled === false,
  );

const configuredModerationReady = (runtime: ProviderRuntime): boolean => {
  const storage = runtime.configurationSummary.privateObjectStorage;
  const classifier = runtime.configurationSummary.mediaClassifier;
  const ocr = runtime.configurationSummary.ocr;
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
    ocr.enabled === false
  );
};

export const createStagingManagedMediaModerationRuntimeResources = async (
  plan: StagingSmokePlan,
  env: NodeJS.ProcessEnv,
  dependencies: StagingManagedMediaModerationRuntimeBindingDependencies = defaultDependencies,
): Promise<StagingManagedMediaModerationRuntimeResources> => {
  const config = dependencies.loadConfig(env);
  if (
    config.NODE_ENV !== 'production' ||
    config.PRIVATE_OBJECT_STORAGE_PROVIDER !== 's3_compatible' ||
    config.SOCIAL_MEDIA_UPLOADS_ENABLED ||
    config.PASSWORD_RESET_DELIVERY_ENABLED
  ) {
    throw new Error('Staging managed-media moderation runtime is not ready');
  }

  const providerRuntime = dependencies.createProviderRuntime(config);
  if (
    !configuredModerationReady(providerRuntime) ||
    !localCapabilitiesDisabled(providerRuntime) ||
    !(await dependencies.verifyCapabilitiesDisabled(plan))
  ) {
    throw new Error('Staging managed-media moderation runtime is not ready');
  }

  const database = dependencies.createDatabase(config.DATABASE_URL);
  try {
    const imageValidator = dependencies.createImageValidator();
    const textModerator = dependencies.createTextModerator(config, database.db);
    const worker = dependencies.createWorker({
      db: database.db,
      storage: providerRuntime.objectStorageProvider!,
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
    const recovery = dependencies.createRecovery(database.db);
    const preparation = dependencies.createPreparation(database.db);
    const verifyCapabilitiesDisabled = (): Promise<boolean> =>
      dependencies.verifyCapabilitiesDisabled(plan);

    return {
      runtime: {
        privateObjectStorageReady: true,
        moderationProvidersReady: true,
        publicCapabilitiesDisabled: true,
        createUploadAdapter: (syntheticOwnerId) =>
          dependencies.createUploadAdapter({
            executionMode: 'staging_pre_enablement',
            db: database.db,
            syntheticOwnerId,
            storage: providerRuntime.objectStorageProvider!,
            imageValidator,
            ...(providerRuntime.mediaDeliveryProvider
              ? { delivery: providerRuntime.mediaDeliveryProvider }
              : {}),
            verifyCapabilitiesDisabled,
          }),
        createAdapter: (syntheticOwnerId) =>
          dependencies.createAdapter({
            executionMode: 'staging_pre_enablement',
            db: database.db,
            syntheticOwnerId,
            worker,
            recovery,
            preparation,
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
