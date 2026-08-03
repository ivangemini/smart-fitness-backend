import { describe, expect, it, vi } from 'vitest';

import type { ProviderRuntime } from '../src/app/provider-runtime.js';
import type { AppConfig } from '../src/config/env.js';
import {
  createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources,
  type StagingManagedMediaDeliveryRecoveryCompositionRuntimeDependencies,
} from '../src/operations/staging-managed-media-delivery-recovery-composition-runtime.js';
import type { StagingSmokePlan } from '../src/operations/staging-smoke-runner.js';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'delivery-recovery-composition-runtime-2026-08-04',
  exactBackendSha: 'f'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: 'synthetic-delivery-recovery-composition',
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
  MEDIA_CLASSIFIER_MAX_ATTEMPTS: 3,
  MEDIA_OCR_MAX_ATTEMPTS: 2,
  MEDIA_CLASSIFIER_TIMEOUT_MS: 4_000,
  MEDIA_OCR_TIMEOUT_MS: 3_000,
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
  const imageValidator = { kind: 'image-validator' } as never;
  const textModerator = { kind: 'text-moderator' } as never;
  const moderationWorker = { processOwnedAsset: vi.fn() };
  const moderationRecovery = { recoverExpiredOwnedAsset: vi.fn() };
  const moderationPreparation = { prepareOwnedRecoveryLease: vi.fn() };
  const deliveryWorker = { processOwnedAsset: vi.fn() };
  const deliveryPreparation = { prepareOwnedRecoveryLease: vi.fn() };
  const deliveryRecovery = { recoverExpiredOwnedAsset: vi.fn() };
  const uploadAdapter = { kind: 'upload-adapter' } as never;
  const moderationAdapter = { kind: 'moderation-adapter' } as never;
  const deliveryAdapter = { kind: 'delivery-adapter' } as never;

  const dependencies: StagingManagedMediaDeliveryRecoveryCompositionRuntimeDependencies =
    {
      loadConfig: vi.fn(() => config),
      createProviderRuntime: vi.fn(() => providerRuntime),
      verifyCapabilitiesDisabled: vi.fn(async () => true),
      createDatabase: vi.fn(() => ({ db, pool }) as never),
      createImageValidator: vi.fn(() => imageValidator),
      createTextModerator: vi.fn(() => textModerator),
      createModerationWorker: vi.fn(() => moderationWorker),
      createModerationRecovery: vi.fn(() => moderationRecovery),
      createModerationPreparation: vi.fn(() => moderationPreparation),
      createDeliveryWorker: vi.fn(() => deliveryWorker),
      createDeliveryPreparation: vi.fn(() => deliveryPreparation),
      createDeliveryRecovery: vi.fn(() => deliveryRecovery),
      createUploadAdapter: vi.fn(() => uploadAdapter),
      createModerationAdapter: vi.fn(() => moderationAdapter),
      createDeliveryAdapter: vi.fn(() => deliveryAdapter),
    };

  return {
    providerRuntime,
    pool,
    db,
    imageValidator,
    textModerator,
    moderationWorker,
    moderationRecovery,
    moderationPreparation,
    deliveryWorker,
    deliveryPreparation,
    deliveryRecovery,
    uploadAdapter,
    moderationAdapter,
    deliveryAdapter,
    dependencies,
  };
};

describe('staging managed-media delivery recovery composition runtime', () => {
  it('shares one configured provider runtime and database across all adapters', async () => {
    const harness = createHarness();
    const resources =
      await createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources(
        plan,
        { PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'not-retained' },
        harness.dependencies,
      );

    expect(resources.runtime).toMatchObject({
      privateObjectStorageReady: true,
      moderationProvidersReady: true,
      immutableDeliveryReady: true,
      publicCapabilitiesDisabled: true,
    });
    expect(harness.dependencies.createDatabase).toHaveBeenCalledWith(
      config.DATABASE_URL,
    );
    expect(harness.dependencies.createTextModerator).toHaveBeenCalledWith(
      config,
      harness.db,
    );
    expect(harness.dependencies.createModerationWorker).toHaveBeenCalledWith({
      db: harness.db,
      storage: harness.providerRuntime.objectStorageProvider,
      classifierProvider: harness.providerRuntime.mediaClassifierProvider,
      ocrProvider: harness.providerRuntime.mediaOcrProvider,
      textModerator: harness.textModerator,
      options: { maxProviderAttempts: 2, providerTimeoutMs: 3_000 },
    });
    expect(harness.dependencies.createDeliveryWorker).toHaveBeenCalledWith({
      db: harness.db,
      storage: harness.providerRuntime.objectStorageProvider,
      delivery: harness.providerRuntime.mediaDeliveryProvider,
    });

    const ownerId = '11111111-1111-4111-8111-111111111111';
    expect(resources.runtime.createUploadAdapter(ownerId)).toBe(
      harness.uploadAdapter,
    );
    expect(resources.runtime.createModerationAdapter(ownerId)).toBe(
      harness.moderationAdapter,
    );
    expect(resources.runtime.createDeliveryAdapter(ownerId)).toBe(
      harness.deliveryAdapter,
    );

    expect(harness.dependencies.createUploadAdapter).toHaveBeenCalledWith({
      executionMode: 'staging_pre_enablement',
      db: harness.db,
      syntheticOwnerId: ownerId,
      storage: harness.providerRuntime.objectStorageProvider,
      imageValidator: harness.imageValidator,
      delivery: harness.providerRuntime.mediaDeliveryProvider,
      verifyCapabilitiesDisabled: expect.any(Function),
    });
    expect(harness.dependencies.createModerationAdapter).toHaveBeenCalledWith({
      executionMode: 'staging_pre_enablement',
      db: harness.db,
      syntheticOwnerId: ownerId,
      worker: harness.moderationWorker,
      recovery: harness.moderationRecovery,
      preparation: harness.moderationPreparation,
      verifyCapabilitiesDisabled: expect.any(Function),
    });
    expect(harness.dependencies.createDeliveryAdapter).toHaveBeenCalledWith({
      executionMode: 'staging_pre_enablement',
      db: harness.db,
      syntheticOwnerId: ownerId,
      worker: harness.deliveryWorker,
      preparation: harness.deliveryPreparation,
      recovery: harness.deliveryRecovery,
      verifyCapabilitiesDisabled: expect.any(Function),
    });

    const deliveryOptions = vi.mocked(
      harness.dependencies.createDeliveryAdapter,
    ).mock.calls[0]?.[0];
    await expect(deliveryOptions?.verifyCapabilitiesDisabled()).resolves.toBe(
      true,
    );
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
        createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources(
          plan,
          {},
          harness.dependencies,
        ),
      ).rejects.toThrow('not ready');
      expect(harness.dependencies.createProviderRuntime).not.toHaveBeenCalled();
      expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
    },
  );

  it.each([
    'privateObjectStorage',
    'mediaClassifier',
    'ocr',
    'immutableMediaDelivery',
  ] as const)('rejects when %s is not ready', async (summaryKey) => {
    const harness = createHarness();
    harness.providerRuntime.configurationSummary[summaryKey] = {
      ...disabledCapability,
      ready: false,
    };

    await expect(
      createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow('not ready');
    expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
  });

  it.each(['objectStorageProvider', 'mediaDeliveryProvider'] as const)(
    'rejects a missing %s before opening the database',
    async (providerKey) => {
      const harness = createHarness();
      harness.providerRuntime[providerKey] = undefined;

      await expect(
        createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources(
          plan,
          {},
          harness.dependencies,
        ),
      ).rejects.toThrow('not ready');
      expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
    },
  );

  it('rejects remote capability enablement before opening the database', async () => {
    const harness = createHarness();
    vi.mocked(
      harness.dependencies.verifyCapabilitiesDisabled,
    ).mockResolvedValue(false);

    await expect(
      createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow('not ready');
    expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
  });

  it.each([
    'createTextModerator',
    'createModerationWorker',
    'createDeliveryWorker',
    'createDeliveryPreparation',
    'createDeliveryRecovery',
  ] as const)('closes the database when %s fails', async (dependencyKey) => {
    const harness = createHarness();
    vi.mocked(harness.dependencies[dependencyKey]).mockImplementation(() => {
      throw new Error(`secret=${'x'.repeat(64)}`);
    });

    await expect(
      createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow();
    expect(harness.pool.end).toHaveBeenCalledTimes(1);
  });
});
