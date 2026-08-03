import { describe, expect, it, vi } from 'vitest';

import type {
  StagingSyntheticAuthLeaseProvider,
  StagingSyntheticAuthLeaseResult,
} from '../src/operations/staging-auth-session-lease.js';
import {
  runStagingManagedMediaModerationRecoveryComposition,
  StagingManagedMediaModerationRecoveryCompositionError,
  type StagingManagedMediaModerationRecoveryCompositionDependencies,
} from '../src/operations/staging-managed-media-moderation-recovery-composition.js';
import type { StagingManagedMediaModerationRecoveryEvidence } from '../src/operations/staging-managed-media-moderation-recovery.js';
import type { StagingManagedMediaModerationRuntimeResources } from '../src/operations/staging-managed-media-moderation-runtime-binding.js';
import type {
  StagingManagedMediaQuarantineLeaseProvider,
  StagingManagedMediaQuarantineLeaseResult,
} from '../src/operations/staging-managed-media-quarantine-lease.js';
import type {
  StagingManagedMediaFixture,
  StagingManagedMediaSmokeEvidence,
} from '../src/operations/staging-managed-media-smoke-contracts.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const ownerId = '11111111-1111-4111-8111-111111111111';
const assetId = '22222222-2222-4222-8222-222222222222';
const timestamp = '2026-08-03T21:00:00.000Z';
const leaseExpiresAt = new Date('2026-08-03T21:00:30.000Z');
const namespace = 'synthetic-moderation-recovery-composition';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'moderation-recovery-composition-2026-08-03',
  exactBackendSha: 'b'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: namespace,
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

const fixture: StagingManagedMediaFixture = {
  fixtureId: `${namespace}-avatar-1`,
  idempotencyKey: `${namespace}-avatar-idempotency-1`,
  assetType: 'avatar',
  mediaType: 'image/png',
  bytes: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  allowedUploadHostname: 'signed-upload.example.test',
};

const passingMedia = (): StagingManagedMediaSmokeEvidence =>
  ({
    outcome: 'passed',
    capabilitiesRemainedDisabled: true,
    assetDeleted: true,
    replayVerified: true,
    cleanupAttempted: false,
    cleanupSucceeded: false,
  }) as StagingManagedMediaSmokeEvidence;

const passingRecovery = (): StagingManagedMediaModerationRecoveryEvidence =>
  ({
    outcome: 'passed',
    capabilitiesRemainedDisabled: true,
    recoveryVerified: true,
    replayVerified: true,
    ownerReadVerified: true,
  }) as StagingManagedMediaModerationRecoveryEvidence;

const createHarness = (options?: {
  runtimeReady?: boolean;
  prepareRuntimeFailure?: boolean;
  authPassed?: boolean;
  mediaEvidence?: StagingManagedMediaSmokeEvidence;
  mediaCallbackPassed?: boolean;
  preparationFailure?: boolean;
  wrongPreparedAsset?: boolean;
  waitFailure?: boolean;
  recoveryEvidence?: StagingManagedMediaModerationRecoveryEvidence;
  recoveryFailure?: boolean;
  closeFailure?: boolean;
}) => {
  const events: string[] = [];
  const uploadAdapter = { kind: 'upload-adapter' } as never;
  const recoveryEvidence = options?.recoveryEvidence ?? passingRecovery();
  const recoveryLease = {
    assetId: options?.wrongPreparedAsset
      ? '33333333-3333-4333-8333-333333333333'
      : assetId,
    assetType: 'avatar' as const,
    stateVersion: 3,
  };
  const moderationAdapter = {
    verifyCapabilitiesDisabled: vi.fn(),
    processOwnedAsset: vi.fn(),
    prepareOwnedRecoveryLease: vi.fn(async () => {
      events.push('prepare');
      if (options?.preparationFailure) {
        throw new Error(`token=${'x'.repeat(64)}`);
      }
      return { lease: recoveryLease, leaseExpiresAt };
    }),
    recoverExpiredOwnedAsset: vi.fn(),
    getOwnedAsset: vi.fn(),
  };
  const close = vi.fn(async () => {
    events.push('close');
    if (options?.closeFailure) throw new Error(`secret=${'y'.repeat(64)}`);
  });
  const runtimeReady = options?.runtimeReady ?? true;
  const resources = {
    runtime: {
      privateObjectStorageReady: runtimeReady,
      moderationProvidersReady: runtimeReady,
      publicCapabilitiesDisabled: runtimeReady,
      createUploadAdapter: vi.fn((candidateOwnerId: string) => {
        events.push(`upload:${candidateOwnerId}`);
        return uploadAdapter;
      }),
      createAdapter: vi.fn((candidateOwnerId: string) => {
        events.push(`moderation:${candidateOwnerId}`);
        return moderationAdapter;
      }),
    },
    close,
  } as unknown as StagingManagedMediaModerationRuntimeResources;

  const mediaEvidence = options?.mediaEvidence ?? passingMedia();
  const mediaCallbackPassed = options?.mediaCallbackPassed ?? true;
  const quarantineProvider: StagingManagedMediaQuarantineLeaseProvider = {
    async withQuarantinedAsset<T>(_input, useAsset) {
      events.push('quarantine');
      let result: T | undefined;
      if (mediaCallbackPassed) {
        result = await useAsset({
          assetId,
          assetType: fixture.assetType,
          stateVersion: 2,
        });
      }
      return {
        media: mediaEvidence,
        callback: {
          started: mediaCallbackPassed,
          outcome: mediaCallbackPassed ? 'passed' : 'failed',
        },
        ...(result === undefined ? {} : { result }),
      } as StagingManagedMediaQuarantineLeaseResult<T>;
    },
  };

  const authPassed = options?.authPassed ?? true;
  const authLeaseProvider: StagingSyntheticAuthLeaseProvider = {
    async withSyntheticSession<T>(
      _input,
      useSession,
    ): Promise<StagingSyntheticAuthLeaseResult<T>> {
      events.push('auth');
      if (!authPassed) {
        return {
          auth: {
            outcome: 'failed',
            accountDeleted: false,
            sessionRevocationVerified: false,
          },
          callback: { started: false, outcome: 'not_run' },
        };
      }
      const result = await useSession({ syntheticOwnerId: ownerId });
      return {
        auth: {
          outcome: 'passed',
          accountDeleted: true,
          sessionRevocationVerified: true,
        },
        callback: { started: true, outcome: 'passed' },
        result,
      };
    },
  };

  const dependencies: StagingManagedMediaModerationRecoveryCompositionDependencies =
    {
      prepareRuntime: vi.fn(async () => {
        events.push('runtime');
        if (options?.prepareRuntimeFailure) {
          throw new Error(`credential=${'z'.repeat(64)}`);
        }
        return resources;
      }),
      createQuarantineLeaseProvider: vi.fn((input) => {
        events.push('quarantine-provider');
        expect(input.adapter).toBe(uploadAdapter);
        return quarantineProvider;
      }),
      waitForLeaseExpiry: vi.fn(async (candidateExpiry) => {
        events.push('wait');
        expect(candidateExpiry).toEqual(leaseExpiresAt);
        if (options?.waitFailure) {
          throw new Error(`clock=${'w'.repeat(64)}`);
        }
      }),
      runRecovery: vi.fn(async (input) => {
        events.push('recover');
        expect(input.syntheticOwnerId).toBe(ownerId);
        expect(input.lease).toEqual(recoveryLease);
        expect(input.adapter).toBe(moderationAdapter);
        if (options?.recoveryFailure) {
          throw new Error(`provider=${'q'.repeat(64)}`);
        }
        return recoveryEvidence;
      }),
    };

  return {
    close,
    authLeaseProvider,
    dependencies,
    events,
  };
};

const runHarness = (
  harness: ReturnType<typeof createHarness>,
  confirmation = stagingSmokeConfirmation(plan),
) =>
  runStagingManagedMediaModerationRecoveryComposition({
    plan,
    confirmation,
    fixture,
    authLeaseProvider: harness.authLeaseProvider,
    env: { PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'not-retained' },
    dependencies: harness.dependencies,
    now: () => new Date(timestamp),
    monotonicNow: () => 100,
  });

describe('staging managed-media moderation recovery composition', () => {
  it('composes bounded claim, expiry wait, recovery, cleanup, and close', async () => {
    const harness = createHarness();
    const evidence = await runHarness(harness);

    expect(evidence).toMatchObject({
      outcome: 'passed',
      runtime: {
        prepared: true,
        privateObjectStorageReady: true,
        moderationProvidersReady: true,
        publicCapabilitiesDisabled: true,
        closed: true,
      },
      auth: {
        started: true,
        outcome: 'passed',
        accountDeleted: true,
        sessionRevocationVerified: true,
      },
      media: {
        started: true,
        outcome: 'passed',
        assetDeleted: true,
        replayVerified: true,
      },
      preparation: {
        started: true,
        outcome: 'passed',
        processingLeasePrepared: true,
        leaseExpiryObserved: true,
      },
      recovery: {
        started: true,
        outcome: 'passed',
        recoveryVerified: true,
        replayVerified: true,
        ownerReadVerified: true,
      },
    });
    expect(harness.events).toEqual([
      'runtime',
      'auth',
      `moderation:${ownerId}`,
      `upload:${ownerId}`,
      'quarantine-provider',
      'quarantine',
      'prepare',
      'wait',
      'recover',
      'close',
    ]);
    expect(harness.close).toHaveBeenCalledTimes(1);

    const serialized = JSON.stringify(evidence);
    expect(serialized).not.toContain(ownerId);
    expect(serialized).not.toContain(assetId);
    expect(serialized).not.toContain(fixture.allowedUploadHostname);
    expect(serialized).not.toContain(
      'PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY',
    );
  });

  it('rejects invalid confirmation before runtime preparation', async () => {
    const harness = createHarness();
    await expect(runHarness(harness, 'INVALID')).rejects.toBeInstanceOf(
      StagingManagedMediaModerationRecoveryCompositionError,
    );
    expect(harness.dependencies.prepareRuntime).not.toHaveBeenCalled();
  });

  it('reports runtime preparation failure without raw error detail', async () => {
    const harness = createHarness({ prepareRuntimeFailure: true });
    const evidence = await runHarness(harness);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'runtime',
      runtime: { prepared: false, closed: false },
      auth: { started: false },
      media: { started: false },
      preparation: { started: false },
      recovery: { started: false },
    });
    expect(JSON.stringify(evidence)).not.toContain('credential=');
  });

  it('closes an unready configured runtime before auth work', async () => {
    const harness = createHarness({ runtimeReady: false });
    await expect(runHarness(harness)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'runtime',
      runtime: { prepared: true, closed: true },
      auth: { started: false },
    });
    expect(harness.close).toHaveBeenCalledTimes(1);
  });

  it('separates auth, media, preparation, and recovery failures', async () => {
    const authHarness = createHarness({ authPassed: false });
    const mediaHarness = createHarness({
      mediaEvidence: {
        ...passingMedia(),
        outcome: 'failed',
        assetDeleted: false,
      },
      mediaCallbackPassed: false,
    });
    const preparationHarness = createHarness({ preparationFailure: true });
    const bindingHarness = createHarness({ wrongPreparedAsset: true });
    const waitHarness = createHarness({ waitFailure: true });
    const recoveryHarness = createHarness({
      recoveryEvidence: {
        ...passingRecovery(),
        outcome: 'failed',
        replayVerified: false,
      },
    });

    await expect(runHarness(authHarness)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'auth',
      runtime: { closed: true },
    });
    await expect(runHarness(mediaHarness)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'media',
      runtime: { closed: true },
    });
    for (const harness of [preparationHarness, bindingHarness, waitHarness]) {
      await expect(runHarness(harness)).resolves.toMatchObject({
        outcome: 'failed',
        failureStage: 'preparation',
        runtime: { closed: true },
      });
    }
    await expect(runHarness(recoveryHarness)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'recovery',
      runtime: { closed: true },
    });
  });

  it('redacts thrown recovery failures into bounded recovery failure', async () => {
    const harness = createHarness({ recoveryFailure: true });
    const evidence = await runHarness(harness);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'recovery',
      preparation: {
        outcome: 'passed',
        processingLeasePrepared: true,
        leaseExpiryObserved: true,
      },
      recovery: { started: false, outcome: 'not_run' },
      runtime: { closed: true },
    });
    expect(JSON.stringify(evidence)).not.toContain('provider=');
  });

  it('makes resource-close failure the final bounded stage', async () => {
    const harness = createHarness({ closeFailure: true });
    const evidence = await runHarness(harness);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'runtime_close',
      runtime: { prepared: true, closed: false },
    });
    expect(JSON.stringify(evidence)).not.toContain('secret=');
  });
});
