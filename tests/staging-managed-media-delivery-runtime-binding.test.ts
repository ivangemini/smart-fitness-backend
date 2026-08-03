import { describe, expect, it, vi } from 'vitest';

import type { ProviderRuntime } from '../src/app/provider-runtime.js';
import type { AppConfig } from '../src/config/env.js';
import {
  createStagingManagedMediaDeliveryRuntimeResources,
  type StagingManagedMediaDeliveryRuntimeBindingDependencies,
} from '../src/operations/staging-managed-media-delivery-runtime-binding.js';
import type { StagingSmokePlan } from '../src/operations/staging-smoke-runner.js';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'delivery-runtime-binding-2026-08-04',
  exactBackendSha: 'e'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: 'synthetic-delivery-runtime-binding',
  requestTimeoutMs: 1_000,
  maxSteps: 1,
  capabilitiesMustRemainDisabled: true,
  steps: [
    {
      id: 'capabilities-disabled',
      method: 'GET',
      path: '/v1/capabilities',
      expectedStatuses: [200],
      verification: 'capabilities_disabled',
    },
  ],
};

const config = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://staging.invalid/smart_fitness',
  PRIVATE_OBJECT_STORAGE_PROVIDER: 's3_compatible',
  IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 's3_compatible',
  SOCIAL_MEDIA_UPLOADS_ENABLED: false,
  PASSWORD_RESET_DELIVERY_ENABLED: false,
} as AppConfig;

const disabledCapability = {
  schemaVersion: 1 as const,
  sourceSupported: true,
  configured: true,
  ready: true,
  enabled: false,
  state: 'disabled' as const,
};

const createProviderRuntimeFixture = (): ProviderRuntime => ({
  objectStorageProvider: { kind: 'storage' } as never,
  mediaDeliveryProvider: { kind: 'delivery' } as never,
  mediaClassifierProvider: { kind: 'classifier' } as never,
  mediaOcrProvider: { kind: 'ocr' } as never,
  passwordResetDelivery: { enabled: false, send: vi.fn() },
  configurationSummary: {
    schemaVersion: 1,
    privateObjectStorage: disabledCapability,
    immutableMediaDelivery: disabledCapability,
    mediaClassifier: disabledCapability,
    ocr: disabledCapability,
    passwordResetDelivery: disabledCapability,
  },
  capabilities: {
    schemaVersion: 1,
    managedAvatars: disabledCapability,
    workoutPostImages: disabledCapability,
    mediaModeration: disabledCapability,
    immutableMediaDelivery: disabledCapability,
    passwordReset: disabledCapability,
  },
});

const createHarness = () => {
  const providerRuntime = createProviderRuntimeFixture();
  const pool = { end: vi.fn(async () => undefined) };
  const db = { kind: 'db' } as never;
  const worker = { processOwnedAsset: vi.fn() };
  const preparation = { prepareOwnedRecoveryLease: vi.fn() };
  const recovery = { recoverExpiredOwnedAsset: vi.fn() };
  const adapter = {
    verifyCapabilitiesDisabled: vi.fn(),
    processOwnedAsset: vi.fn(),
    prepareOwnedRecoveryLease: vi.fn(),
    recoverExpiredOwnedAsset: vi.fn(),
    getOwnedAsset: vi.fn(),
  };
  const dependencies: StagingManagedMediaDeliveryRuntimeBindingDependencies = {
    loadConfig: vi.fn(() => config),
    createProviderRuntime: vi.fn(() => providerRuntime),
    verifyCapabilitiesDisabled: vi.fn(async () => true),
    createDatabase: vi.fn(() => ({ db, pool }) as never),
    createWorker: vi.fn(() => worker),
    createPreparation: vi.fn(() => preparation),
    createRecovery: vi.fn(() => recovery),
    createAdapter: vi.fn(() => adapter),
  };
  return {
    providerRuntime,
    pool,
    db,
    worker,
    preparation,
    recovery,
    adapter,
    dependencies,
  };
};

describe('staging managed-media delivery runtime binding', () => {
  it('shares one configured runtime across delivery processing, preparation, and recovery', async () => {
    const harness = createHarness();
    const resources = await createStagingManagedMediaDeliveryRuntimeResources(
      plan,
      { IMMUTABLE_MEDIA_DELIVERY_SECRET_ACCESS_KEY: 'not-retained' },
      harness.dependencies,
    );

    expect(resources.runtime.privateObjectStorageReady).toBe(true);
    expect(resources.runtime.immutableDeliveryReady).toBe(true);
    expect(resources.runtime.publicCapabilitiesDisabled).toBe(true);
    expect(
      harness.dependencies.verifyCapabilitiesDisabled,
    ).toHaveBeenCalledWith(plan);
    expect(harness.dependencies.createDatabase).toHaveBeenCalledWith(
      config.DATABASE_URL,
    );
    expect(harness.dependencies.createWorker).toHaveBeenCalledWith({
      db: harness.db,
      storage: harness.providerRuntime.objectStorageProvider,
      delivery: harness.providerRuntime.mediaDeliveryProvider,
    });
    expect(harness.dependencies.createPreparation).toHaveBeenCalledWith({
      db: harness.db,
    });
    expect(harness.dependencies.createRecovery).toHaveBeenCalledWith({
      db: harness.db,
      delivery: harness.providerRuntime.mediaDeliveryProvider,
    });

    const ownerId = '11111111-1111-4111-8111-111111111111';
    expect(resources.runtime.createAdapter(ownerId)).toBe(harness.adapter);
    expect(harness.dependencies.createAdapter).toHaveBeenCalledWith({
      executionMode: 'staging_pre_enablement',
      db: harness.db,
      syntheticOwnerId: ownerId,
      worker: harness.worker,
      preparation: harness.preparation,
      recovery: harness.recovery,
      verifyCapabilitiesDisabled: expect.any(Function),
    });

    const options = vi.mocked(harness.dependencies.createAdapter).mock
      .calls[0]?.[0];
    await expect(options?.verifyCapabilitiesDisabled()).resolves.toBe(true);
    expect(
      harness.dependencies.verifyCapabilitiesDisabled,
    ).toHaveBeenCalledTimes(2);

    await resources.close();
    expect(harness.pool.end).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ ...config, NODE_ENV: 'development' }, 'non-production'],
    [
      { ...config, PRIVATE_OBJECT_STORAGE_PROVIDER: 'memory' },
      'memory storage',
    ],
    [
      { ...config, IMMUTABLE_MEDIA_DELIVERY_PROVIDER: 'memory' },
      'memory delivery',
    ],
    [{ ...config, SOCIAL_MEDIA_UPLOADS_ENABLED: true }, 'public media enabled'],
    [
      { ...config, PASSWORD_RESET_DELIVERY_ENABLED: true },
      'password reset enabled',
    ],
  ] as const)(
    'rejects %s config before provider or database access',
    async (candidate) => {
      const harness = createHarness();
      vi.mocked(harness.dependencies.loadConfig).mockReturnValue(
        candidate as AppConfig,
      );

      await expect(
        createStagingManagedMediaDeliveryRuntimeResources(
          plan,
          {},
          harness.dependencies,
        ),
      ).rejects.toThrow('not ready');
      expect(harness.dependencies.createProviderRuntime).not.toHaveBeenCalled();
      expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
    },
  );

  it.each(['privateObjectStorage', 'immutableMediaDelivery'] as const)(
    'rejects when %s is not ready before opening the database',
    async (summaryKey) => {
      const harness = createHarness();
      harness.providerRuntime.configurationSummary[summaryKey] = {
        ...disabledCapability,
        ready: false,
      };

      await expect(
        createStagingManagedMediaDeliveryRuntimeResources(
          plan,
          {},
          harness.dependencies,
        ),
      ).rejects.toThrow('not ready');
      expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
    },
  );

  it('rejects a missing configured provider instance before opening the database', async () => {
    const harness = createHarness();
    harness.providerRuntime.mediaDeliveryProvider = undefined;

    await expect(
      createStagingManagedMediaDeliveryRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow('not ready');
    expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
  });

  it('rejects remote capability enablement before opening the database', async () => {
    const harness = createHarness();
    vi.mocked(
      harness.dependencies.verifyCapabilitiesDisabled,
    ).mockResolvedValue(false);

    await expect(
      createStagingManagedMediaDeliveryRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow('not ready');
    expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
  });

  it.each(['createPreparation', 'createRecovery'] as const)(
    'closes the database when %s construction fails',
    async (dependencyKey) => {
      const harness = createHarness();
      vi.mocked(harness.dependencies[dependencyKey]).mockImplementation(() => {
        throw new Error(`secret=${'x'.repeat(64)}`);
      });

      await expect(
        createStagingManagedMediaDeliveryRuntimeResources(
          plan,
          {},
          harness.dependencies,
        ),
      ).rejects.toThrow();
      expect(harness.pool.end).toHaveBeenCalledTimes(1);
    },
  );
});
