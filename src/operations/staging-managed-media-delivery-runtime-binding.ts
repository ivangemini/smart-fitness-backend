import type { ProviderRuntime } from '../app/provider-runtime.js';
import { createProviderRuntime } from '../app/provider-runtime.js';
import type { AppConfig } from '../config/env.js';
import { loadEnv } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import type { RepositoryDb } from '../db/repository.js';
import type { ManagedMediaDeliveryProvider } from '../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import {
  createSocialMediaDeliveryRecoveryService,
  createSocialMediaDeliveryWorker,
  type SocialMediaDeliveryRecoveryService,
  type SocialMediaDeliveryWorker,
} from '../services/social-media-delivery/index.js';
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
type DeliveryWorkerPort = Pick<SocialMediaDeliveryWorker, 'processOwnedAsset'>;
type DeliveryRecoveryPort = Pick<
  SocialMediaDeliveryRecoveryService,
  'recoverExpiredOwnedAsset'
>;

export type StagingManagedMediaDeliveryRuntime = {
  privateObjectStorageReady: true;
  immutableDeliveryReady: true;
  publicCapabilitiesDisabled: true;
  createAdapter(
    syntheticOwnerId: string,
  ): StagingManagedMediaDeliveryOperationalAdapter;
};

export type StagingManagedMediaDeliveryRuntimeResources = {
  runtime: StagingManagedMediaDeliveryRuntime;
  close(): Promise<void>;
};

export type StagingManagedMediaDeliveryRuntimeBindingDependencies = {
  loadConfig(env: NodeJS.ProcessEnv): AppConfig;
  createProviderRuntime(config: AppConfig): ProviderRuntime;
  verifyCapabilitiesDisabled(plan: StagingSmokePlan): Promise<boolean>;
  createDatabase(databaseUrl: string): DatabaseResources;
  createWorker(input: {
    db: RepositoryDb;
    storage: PrivateObjectStorageProvider;
    delivery: ManagedMediaDeliveryProvider;
  }): DeliveryWorkerPort;
  createPreparation(input: {
    db: RepositoryDb;
  }): StagingManagedMediaDeliveryPreparationAdapter;
  createRecovery(input: {
    db: RepositoryDb;
    delivery: ManagedMediaDeliveryProvider;
  }): DeliveryRecoveryPort;
  createAdapter(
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

const defaultDependencies: StagingManagedMediaDeliveryRuntimeBindingDependencies =
  {
    loadConfig: (env) => loadEnv(env),
    createProviderRuntime: (config) => createProviderRuntime(config),
    verifyCapabilitiesDisabled: verifyReleasedCapabilitiesDisabled,
    createDatabase: (databaseUrl) => createDatabase(databaseUrl),
    createWorker: ({ db, storage, delivery }) =>
      createSocialMediaDeliveryWorker(db, storage, delivery),
    createPreparation: ({ db }) =>
      createStagingManagedMediaDeliveryRecoveryPreparationService(db),
    createRecovery: ({ db, delivery }) =>
      createSocialMediaDeliveryRecoveryService(db, delivery),
    createAdapter: (options) =>
      createStagingManagedMediaDeliveryOperationalAdapter(options),
  };

const localCapabilitiesDisabled = (runtime: ProviderRuntime): boolean =>
  providerCapabilityKeys.every(
    (key) => runtime.capabilities[key].enabled === false,
  );

const configuredDeliveryReady = (runtime: ProviderRuntime): boolean => {
  const storage = runtime.configurationSummary.privateObjectStorage;
  const delivery = runtime.configurationSummary.immutableMediaDelivery;
  return (
    storage.configured &&
    storage.ready &&
    storage.enabled === false &&
    runtime.objectStorageProvider !== undefined &&
    delivery.configured &&
    delivery.ready &&
    delivery.enabled === false &&
    runtime.mediaDeliveryProvider !== undefined
  );
};

export const createStagingManagedMediaDeliveryRuntimeResources = async (
  plan: StagingSmokePlan,
  env: NodeJS.ProcessEnv,
  dependencies: StagingManagedMediaDeliveryRuntimeBindingDependencies = defaultDependencies,
): Promise<StagingManagedMediaDeliveryRuntimeResources> => {
  const config = dependencies.loadConfig(env);
  if (
    config.NODE_ENV !== 'production' ||
    config.PRIVATE_OBJECT_STORAGE_PROVIDER !== 's3_compatible' ||
    config.IMMUTABLE_MEDIA_DELIVERY_PROVIDER !== 's3_compatible' ||
    config.SOCIAL_MEDIA_UPLOADS_ENABLED ||
    config.PASSWORD_RESET_DELIVERY_ENABLED
  ) {
    throw new Error('Staging managed-media delivery runtime is not ready');
  }

  const providerRuntime = dependencies.createProviderRuntime(config);
  if (
    !configuredDeliveryReady(providerRuntime) ||
    !localCapabilitiesDisabled(providerRuntime) ||
    !(await dependencies.verifyCapabilitiesDisabled(plan))
  ) {
    throw new Error('Staging managed-media delivery runtime is not ready');
  }

  const database = dependencies.createDatabase(config.DATABASE_URL);
  try {
    const delivery = providerRuntime.mediaDeliveryProvider!;
    const worker = dependencies.createWorker({
      db: database.db,
      storage: providerRuntime.objectStorageProvider!,
      delivery,
    });
    const preparation = dependencies.createPreparation({ db: database.db });
    const recovery = dependencies.createRecovery({
      db: database.db,
      delivery,
    });
    const verifyCapabilitiesDisabled = (): Promise<boolean> =>
      dependencies.verifyCapabilitiesDisabled(plan);

    return {
      runtime: {
        privateObjectStorageReady: true,
        immutableDeliveryReady: true,
        publicCapabilitiesDisabled: true,
        createAdapter: (syntheticOwnerId) =>
          dependencies.createAdapter({
            executionMode: 'staging_pre_enablement',
            db: database.db,
            syntheticOwnerId,
            worker,
            preparation,
            recovery,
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
