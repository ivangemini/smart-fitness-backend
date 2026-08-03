import { describe, expect, it, vi } from 'vitest';

import type { ProviderRuntime } from '../src/app/provider-runtime.js';
import type { AppConfig } from '../src/config/env.js';
import {
  createStagingManagedMediaModerationRuntimeResources,
  type StagingManagedMediaModerationRuntimeBindingDependencies,
} from '../src/operations/staging-managed-media-moderation-runtime-binding.js';
import type { StagingSmokePlan } from '../src/operations/staging-smoke-runner.js';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'moderation-runtime-binding-2026-08-03',
  exactBackendSha: 'f'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: 'synthetic-moderation-runtime-binding',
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
  SOCIAL_MEDIA_UPLOADS_ENABLED: false,
  PASSWORD_RESET_DELIVERY_ENABLED: false,
  SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED: false,
  SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS: 2,
  MEDIA_CLASSIFIER_MAX_ATTEMPTS: 3,
  MEDIA_OCR_MAX_ATTEMPTS: 2,
  MEDIA_CLASSIFIER_TIMEOUT_MS: 9_000,
  MEDIA_OCR_TIMEOUT_MS: 7_000,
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
  const imageValidator = { validate: vi.fn() } as never;
  const textModerator = { moderateText: vi.fn() };
  const worker = { processOwnedAsset: vi.fn() };
  const preparation = { prepareOwnedRecoveryLease: vi.fn() };
  const recovery = { recoverExpiredOwnedAsset: vi.fn() };
  const uploadAdapter = {
    verifyCapabilitiesDisabled: vi.fn(),
    createUpload: vi.fn(),
    putSignedUpload: vi.fn(),
    completeUpload: vi.fn(),
    getAsset: vi.fn(),
    deleteAsset: vi.fn(),
  };
  const moderationAdapter = {
    verifyCapabilitiesDisabled: vi.fn(),
    processOwnedAsset: vi.fn(),
    prepareOwnedRecoveryLease: vi.fn(),
    recoverExpiredOwnedAsset: vi.fn(),
    getOwnedAsset: vi.fn(),
  };
  const dependencies: StagingManagedMediaModerationRuntimeBindingDependencies =
    {
      loadConfig: vi.fn(() => config),
      createProviderRuntime: vi.fn(() => providerRuntime),
      verifyCapabilitiesDisabled: vi.fn(async () => true),
      createDatabase: vi.fn(() => ({ db, pool }) as never),
      createImageValidator: vi.fn(() => imageValidator),
      createTextModerator: vi.fn(() => textModerator),
      createWorker: vi.fn(() => worker),
      createRecovery: vi.fn(() => recovery),
      createPreparation: vi.fn(() => preparation),
      createUploadAdapter: vi.fn(() => uploadAdapter),
      createAdapter: vi.fn(() => moderationAdapter),
    };
  return {
    providerRuntime,
    pool,
    db,
    imageValidator,
    textModerator,
    worker,
    preparation,
    recovery,
    uploadAdapter,
    moderationAdapter,
    dependencies,
  };
};

describe('staging managed-media moderation runtime binding', () => {
  it('shares one configured runtime across quarantine, processing, preparation, and recovery', async () => {
    const harness = createHarness();
    const resources = await createStagingManagedMediaModerationRuntimeResources(
      plan,
      { PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'not-retained' },
      harness.dependencies,
    );

    expect(resources.runtime.privateObjectStorageReady).toBe(true);
    expect(resources.runtime.moderationProvidersReady).toBe(true);
    expect(resources.runtime.publicCapabilitiesDisabled).toBe(true);
    expect(
      harness.dependencies.verifyCapabilitiesDisabled,
    ).toHaveBeenCalledWith(plan);
    expect(harness.dependencies.createDatabase).toHaveBeenCalledWith(
      config.DATABASE_URL,
    );
    expect(harness.dependencies.createImageValidator).toHaveBeenCalledTimes(1);
    expect(harness.dependencies.createTextModerator).toHaveBeenCalledWith(
      config,
      harness.db,
    );
    expect(harness.dependencies.createWorker).toHaveBeenCalledWith({
      db: harness.db,
      storage: harness.providerRuntime.objectStorageProvider,
      classifierProvider: harness.providerRuntime.mediaClassifierProvider,
      ocrProvider: harness.providerRuntime.mediaOcrProvider,
      textModerator: harness.textModerator,
      options: {
        maxProviderAttempts: 2,
        providerTimeoutMs: 7_000,
      },
    });
    expect(harness.dependencies.createRecovery).toHaveBeenCalledWith(
      harness.db,
    );
    expect(harness.dependencies.createPreparation).toHaveBeenCalledWith(
      harness.db,
    );

    const ownerId = '11111111-1111-4111-8111-111111111111';
    expect(resources.runtime.createUploadAdapter(ownerId)).toBe(
      harness.uploadAdapter,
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

    expect(resources.runtime.createAdapter(ownerId)).toBe(
      harness.moderationAdapter,
    );
    expect(harness.dependencies.createAdapter).toHaveBeenCalledWith({
      executionMode: 'staging_pre_enablement',
      db: harness.db,
      syntheticOwnerId: ownerId,
      worker: harness.worker,
      preparation: harness.preparation,
      recovery: harness.recovery,
      verifyCapabilitiesDisabled: expect.any(Function),
    });

    const uploadOptions = vi.mocked(harness.dependencies.createUploadAdapter)
      .mock.calls[0]?.[0];
    const moderationOptions = vi.mocked(harness.dependencies.createAdapter).mock
      .calls[0]?.[0];
    await expect(uploadOptions?.verifyCapabilitiesDisabled()).resolves.toBe(
      true,
    );
    await expect(moderationOptions?.verifyCapabilitiesDisabled()).resolves.toBe(
      true,
    );
    expect(
      harness.dependencies.verifyCapabilitiesDisabled,
    ).toHaveBeenCalledTimes(3);

    await resources.close();
    expect(harness.pool.end).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ ...config, NODE_ENV: 'development' }, 'non-production'],
    [
      { ...config, PRIVATE_OBJECT_STORAGE_PROVIDER: 'memory' },
      'memory storage',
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
        createStagingManagedMediaModerationRuntimeResources(
          plan,
          {},
          harness.dependencies,
        ),
      ).rejects.toThrow('not ready');
      expect(harness.dependencies.createProviderRuntime).not.toHaveBeenCalled();
      expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
    },
  );

  it.each(['privateObjectStorage', 'mediaClassifier', 'ocr'] as const)(
    'rejects when %s is not ready before opening the database',
    async (summaryKey) => {
      const harness = createHarness();
      harness.providerRuntime.configurationSummary[summaryKey] = {
        ...disabledCapability,
        ready: false,
      };

      await expect(
        createStagingManagedMediaModerationRuntimeResources(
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
      createStagingManagedMediaModerationRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow('not ready');
    expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
  });

  it('closes the database if post-open resource construction fails', async () => {
    const harness = createHarness();
    vi.mocked(harness.dependencies.createPreparation).mockImplementation(() => {
      throw new Error(`secret=${'x'.repeat(64)}`);
    });

    await expect(
      createStagingManagedMediaModerationRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow();
    expect(harness.pool.end).toHaveBeenCalledTimes(1);
  });
});
