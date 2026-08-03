import type { AppConfig } from '../config/env.js';
import { loadEnv } from '../config/env.js';
import { createProviderRuntime, type ProviderRuntime } from '../app/provider-runtime.js';
import { createDatabase } from '../db/client.js';
import { SocialMediaImageValidator } from '../modules/social-media/image-validator.js';
import {
  createStagingManagedMediaOperationalAdapter,
  type StagingManagedMediaOperationalAdapterOptions,
} from './staging-managed-media-operational-adapter.js';
import type {
  StagingManagedMediaRuntime,
} from './staging-managed-media-composition.js';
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

export type StagingManagedMediaRuntimeResources = {
  runtime: StagingManagedMediaRuntime;
  close(): Promise<void>;
};

export type StagingManagedMediaRuntimeBindingDependencies = {
  loadConfig(env: NodeJS.ProcessEnv): AppConfig;
  createProviderRuntime(config: AppConfig): ProviderRuntime;
  verifyCapabilitiesDisabled(plan: StagingSmokePlan): Promise<boolean>;
  createDatabase(databaseUrl: string): DatabaseResources;
  createImageValidator(): SocialMediaImageValidator;
  createAdapter(
    options: StagingManagedMediaOperationalAdapterOptions,
  ): StagingManagedMediaSmokeAdapter;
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
  return (
    evidence.outcome === 'passed' &&
    evidence.capabilitiesRemainedDisabled
  );
};

const defaultDependencies: StagingManagedMediaRuntimeBindingDependencies = {
  loadConfig: (env) => loadEnv(env),
  createProviderRuntime: (config) => createProviderRuntime(config),
  verifyCapabilitiesDisabled: verifyReleasedCapabilitiesDisabled,
  createDatabase: (databaseUrl) => createDatabase(databaseUrl),
  createImageValidator: () => new SocialMediaImageValidator(),
  createAdapter: (options) =>
    createStagingManagedMediaOperationalAdapter(options),
};

const localCapabilitiesDisabled = (runtime: ProviderRuntime): boolean =>
  providerCapabilityKeys.every(
    (key) => runtime.capabilities[key].enabled === false,
  );

const privateStorageReady = (runtime: ProviderRuntime): boolean => {
  const capability = runtime.configurationSummary.privateObjectStorage;
  return (
    capability.configured &&
    capability.ready &&
    capability.enabled === false &&
    runtime.objectStorageProvider !== undefined
  );
};

export const createStagingManagedMediaRuntimeResources = async (
  plan: StagingSmokePlan,
  env: NodeJS.ProcessEnv,
  dependencies: StagingManagedMediaRuntimeBindingDependencies =
    defaultDependencies,
): Promise<StagingManagedMediaRuntimeResources> => {
  const config = dependencies.loadConfig(env);
  if (
    config.NODE_ENV !== 'production' ||
    config.PRIVATE_OBJECT_STORAGE_PROVIDER !== 's3_compatible' ||
    config.SOCIAL_MEDIA_UPLOADS_ENABLED ||
    config.PASSWORD_RESET_DELIVERY_ENABLED
  ) {
    throw new Error('Staging managed-media runtime is not ready');
  }

  const providerRuntime = dependencies.createProviderRuntime(config);
  if (
    !privateStorageReady(providerRuntime) ||
    !localCapabilitiesDisabled(providerRuntime) ||
    !(await dependencies.verifyCapabilitiesDisabled(plan))
  ) {
    throw new Error('Staging managed-media runtime is not ready');
  }

  const database = dependencies.createDatabase(config.DATABASE_URL);
  try {
    const imageValidator = dependencies.createImageValidator();
    const verifyCapabilitiesDisabled = (): Promise<boolean> =>
      dependencies.verifyCapabilitiesDisabled(plan);

    const runtime: StagingManagedMediaRuntime = {
      privateObjectStorageReady: true,
      publicCapabilitiesDisabled: true,
      createAdapter: (syntheticOwnerId) =>
        dependencies.createAdapter({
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
    };

    return {
      runtime,
      close: () => database.pool.end(),
    };
  } catch (error) {
    await database.pool.end();
    throw error;
  }
};
