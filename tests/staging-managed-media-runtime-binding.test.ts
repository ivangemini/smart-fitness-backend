import { describe, expect, it, vi } from 'vitest';

import type { ProviderRuntime } from '../src/app/provider-runtime.js';
import type { AppConfig } from '../src/config/env.js';
import {
  createStagingManagedMediaRuntimeResources,
  type StagingManagedMediaRuntimeBindingDependencies,
} from '../src/operations/staging-managed-media-runtime-binding.js';
import type { StagingSmokePlan } from '../src/operations/staging-smoke-runner.js';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'runtime-binding-2026-08-03',
  exactBackendSha: 'e'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: 'synthetic-runtime-binding',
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
  const imageValidator = { kind: 'validator' } as never;
  const adapter = {
    verifyCapabilitiesDisabled: vi.fn(),
    createUpload: vi.fn(),
    putSignedUpload: vi.fn(),
    completeUpload: vi.fn(),
    getAsset: vi.fn(),
    deleteAsset: vi.fn(),
  };
  const dependencies: StagingManagedMediaRuntimeBindingDependencies = {
    loadConfig: vi.fn(() => config),
    createProviderRuntime: vi.fn(() => providerRuntime),
    verifyCapabilitiesDisabled: vi.fn(async () => true),
    createDatabase: vi.fn(() => ({ db, pool }) as never),
    createImageValidator: vi.fn(() => imageValidator),
    createAdapter: vi.fn(() => adapter),
  };
  return {
    providerRuntime,
    pool,
    db,
    imageValidator,
    adapter,
    dependencies,
  };
};

describe('staging managed-media runtime binding', () => {
  it('requires production-shaped S3 staging config and binds one owner adapter', async () => {
    const harness = createHarness();
    const resources = await createStagingManagedMediaRuntimeResources(
      plan,
      { PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'not-retained' },
      harness.dependencies,
    );

    expect(resources.runtime.privateObjectStorageReady).toBe(true);
    expect(resources.runtime.publicCapabilitiesDisabled).toBe(true);
    expect(harness.dependencies.verifyCapabilitiesDisabled).toHaveBeenCalledWith(
      plan,
    );
    expect(harness.dependencies.createDatabase).toHaveBeenCalledWith(
      config.DATABASE_URL,
    );

    const ownerId = '11111111-1111-4111-8111-111111111111';
    expect(resources.runtime.createAdapter(ownerId)).toBe(harness.adapter);
    expect(harness.dependencies.createAdapter).toHaveBeenCalledWith({
      executionMode: 'staging_pre_enablement',
      db: harness.db,
      syntheticOwnerId: ownerId,
      storage: harness.providerRuntime.objectStorageProvider,
      imageValidator: harness.imageValidator,
      delivery: harness.providerRuntime.mediaDeliveryProvider,
      verifyCapabilitiesDisabled: expect.any(Function),
    });

    const options = vi.mocked(harness.dependencies.createAdapter).mock.calls[0]?.[0];
    await expect(options?.verifyCapabilitiesDisabled()).resolves.toBe(true);
    expect(harness.dependencies.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(
      2,
    );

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
  ] as const)('rejects %s config before provider or database access', async (candidate) => {
    const harness = createHarness();
    vi.mocked(harness.dependencies.loadConfig).mockReturnValue(
      candidate as AppConfig,
    );

    await expect(
      createStagingManagedMediaRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow('not ready');
    expect(harness.dependencies.createProviderRuntime).not.toHaveBeenCalled();
    expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
  });

  it('rejects a remote enabled-capability result before opening the database', async () => {
    const harness = createHarness();
    vi.mocked(
      harness.dependencies.verifyCapabilitiesDisabled,
    ).mockResolvedValue(false);

    await expect(
      createStagingManagedMediaRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow('not ready');
    expect(harness.dependencies.createDatabase).not.toHaveBeenCalled();
  });

  it('closes the database if post-open resource construction fails', async () => {
    const harness = createHarness();
    vi.mocked(harness.dependencies.createImageValidator).mockImplementation(() => {
      throw new Error(`secret=${'x'.repeat(64)}`);
    });

    await expect(
      createStagingManagedMediaRuntimeResources(
        plan,
        {},
        harness.dependencies,
      ),
    ).rejects.toThrow();
    expect(harness.pool.end).toHaveBeenCalledTimes(1);
  });
});
