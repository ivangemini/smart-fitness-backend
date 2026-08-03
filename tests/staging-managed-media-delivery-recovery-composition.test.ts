import { describe, expect, it, vi } from 'vitest';

import type {
  StagingSyntheticAuthLeaseProvider,
  StagingSyntheticAuthLeaseResult,
} from '../src/operations/staging-auth-session-lease.js';
import {
  runStagingManagedMediaDeliveryRecoveryComposition,
  StagingManagedMediaDeliveryRecoveryCompositionError,
  type StagingManagedMediaDeliveryRecoveryCompositionDependencies,
} from '../src/operations/staging-managed-media-delivery-recovery-composition.js';
import type { StagingManagedMediaDeliveryRecoveryEvidence } from '../src/operations/staging-managed-media-delivery-recovery.js';
import type { StagingManagedMediaModerationProcessingEvidence } from '../src/operations/staging-managed-media-moderation-processing.js';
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
const timestamp = '2026-08-04T01:00:00.000Z';
const leaseExpiresAt = new Date('2026-08-04T01:00:30.000Z');
const namespace = 'synthetic-delivery-recovery-composition';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'delivery-recovery-composition-2026-08-04',
  exactBackendSha: 'a'.repeat(40),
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

const passingModeration = (): StagingManagedMediaModerationProcessingEvidence =>
  ({
    outcome: 'passed',
    capabilitiesRemainedDisabled: true,
    processingVerified: true,
    replayVerified: true,
    ownerReadVerified: true,
    decision: 'allow',
  }) as StagingManagedMediaModerationProcessingEvidence;

const passingRecovery = (): StagingManagedMediaDeliveryRecoveryEvidence =>
  ({
    outcome: 'passed',
    capabilitiesRemainedDisabled: true,
    immutablePrefixCleanupVerified: true,
    recoveryVerified: true,
    replayVerified: true,
    ownerReadVerified: true,
  }) as StagingManagedMediaDeliveryRecoveryEvidence;

const createHarness = (options?: {
  runtimeReady?: boolean;
  prepareRuntimeFailure?: boolean;
  authPassed?: boolean;
  mediaEvidence?: StagingManagedMediaSmokeEvidence;
  mediaCallbackPassed?: boolean;
  moderationEvidence?: StagingManagedMediaModerationProcessingEvidence;
  moderationFailure?: boolean;
  preparationFailure?: boolean;
  waitFailure?: boolean;
  recoveryEvidence?: StagingManagedMediaDeliveryRecoveryEvidence;
  recoveryFailure?: boolean;
  closeFailure?: boolean;
}) => {
  const events: string[] = [];
  const uploadAdapter = { kind: 'upload-adapter' } as never;
  const moderationAdapter = { kind: 'moderation-adapter' } as never;
  const deliveryAdapter = {
    prepareOwnedRecoveryLease: vi.fn(async () => {
      events.push('prepare');
      if (options?.preparationFailure) {
        throw new Error(`token=${'p'.repeat(64)}`);
      }
      return {
        lease: {
          assetId,
          assetType: fixture.assetType,
          stateVersion: 4,
        },
        leaseExpiresAt,
      };
    }),
  } as never;
  const runtimeReady = options?.runtimeReady ?? true;
  const close = vi.fn(async () => {
    events.push('close');
    if (options?.closeFailure) throw new Error(`secret=${'x'.repeat(64)}`);
  });
  const resources = {
    runtime: {
      privateObjectStorageReady: runtimeReady,
      moderationProvidersReady: runtimeReady,
      immutableDeliveryReady: runtimeReady,
      publicCapabilitiesDisabled: runtimeReady,
      createUploadAdapter: vi.fn((candidateOwnerId: string) => {
        events.push(`upload:${candidateOwnerId}`);
        return uploadAdapter;
      }),
      createModerationAdapter: vi.fn((candidateOwnerId: string) => {
        events.push(`moderation-adapter:${candidateOwnerId}`);
        return moderationAdapter;
      }),
      createDeliveryAdapter: vi.fn((candidateOwnerId: string) => {
        events.push(`delivery-adapter:${candidateOwnerId}`);
        return deliveryAdapter;
      }),
    },
    close,
  } as never;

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
        media: options?.mediaEvidence ?? passingMedia(),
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

  const dependencies: StagingManagedMediaDeliveryRecoveryCompositionDependencies =
    {
      prepareRuntime: vi.fn(async () => {
        events.push('runtime');
        if (options?.prepareRuntimeFailure) {
          throw new Error(`credential=${'r'.repeat(64)}`);
        }
        return resources;
      }),
      createQuarantineLeaseProvider: vi.fn((input) => {
        events.push('quarantine-provider');
        expect(input.adapter).toBe(uploadAdapter);
        return quarantineProvider;
      }),
      runModerationProcessing: vi.fn(async (input) => {
        events.push('moderate');
        expect(input.syntheticOwnerId).toBe(ownerId);
        expect(input.lease.assetId).toBe(assetId);
        expect(input.adapter).toBe(moderationAdapter);
        if (options?.moderationFailure) {
          throw new Error(`provider=${'m'.repeat(64)}`);
        }
        return options?.moderationEvidence ?? passingModeration();
      }),
      waitForLeaseExpiry: vi.fn(async (candidate) => {
        events.push('wait');
        expect(candidate).toEqual(leaseExpiresAt);
        if (options?.waitFailure) {
          throw new Error('lease wait failed');
        }
      }),
      runRecovery: vi.fn(async (input) => {
        events.push('recover');
        expect(input.syntheticOwnerId).toBe(ownerId);
        expect(input.lease).toEqual({
          assetId,
          assetType: fixture.assetType,
          stateVersion: 4,
        });
        expect(input.adapter).toBe(deliveryAdapter);
        if (options?.recoveryFailure) {
          throw new Error(`object-key=${'d'.repeat(64)}`);
        }
        return options?.recoveryEvidence ?? passingRecovery();
      }),
    };

  return {
    events,
    resources,
    close,
    deliveryAdapter,
    authLeaseProvider,
    dependencies,
  };
};

const runHarness = (
  harness: ReturnType<typeof createHarness>,
  confirmation = stagingSmokeConfirmation(plan),
) =>
  runStagingManagedMediaDeliveryRecoveryComposition({
    plan,
    confirmation,
    fixture,
    authLeaseProvider: harness.authLeaseProvider,
    env: { PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'not-retained' },
    dependencies: harness.dependencies,
    now: () => new Date(timestamp),
    monotonicNow: () => 100,
  });

describe('staging managed-media delivery recovery composition', () => {
  it('composes auth, quarantine, moderation allow, delivery expiry, recovery, cleanup, and close', async () => {
    const harness = createHarness();

    const evidence = await runHarness(harness);

    expect(evidence).toMatchObject({
      outcome: 'passed',
      runtime: {
        prepared: true,
        privateObjectStorageReady: true,
        moderationProvidersReady: true,
        immutableDeliveryReady: true,
        publicCapabilitiesDisabled: true,
        closed: true,
      },
      auth: {
        started: true,
        outcome: 'passed',
        callbackOutcome: 'passed',
        accountDeleted: true,
        sessionRevocationVerified: true,
      },
      media: {
        started: true,
        outcome: 'passed',
        callbackOutcome: 'passed',
        capabilitiesRemainedDisabled: true,
        assetDeleted: true,
        replayVerified: true,
      },
      moderation: {
        started: true,
        outcome: 'passed',
        decision: 'allow',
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
        immutablePrefixCleanupVerified: true,
        recoveryVerified: true,
        replayVerified: true,
        ownerReadVerified: true,
      },
    });
    expect(harness.events).toEqual([
      'runtime',
      'auth',
      `upload:${ownerId}`,
      'quarantine-provider',
      'quarantine',
      `moderation-adapter:${ownerId}`,
      `delivery-adapter:${ownerId}`,
      'moderate',
      'prepare',
      'wait',
      'recover',
      'close',
    ]);
    expect(harness.close).toHaveBeenCalledTimes(1);

    const serialized = JSON.stringify(evidence);
    expect(serialized).not.toContain(ownerId);
    expect(serialized).not.toContain(assetId);
    expect(serialized).not.toContain(leaseExpiresAt.toISOString());
    expect(serialized).not.toContain(fixture.allowedUploadHostname);
    expect(serialized).not.toContain(
      'PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY',
    );
  });

  it('rejects invalid confirmation before runtime preparation', async () => {
    const harness = createHarness();

    await expect(runHarness(harness, 'invalid')).rejects.toBeInstanceOf(
      StagingManagedMediaDeliveryRecoveryCompositionError,
    );
    expect(harness.dependencies.prepareRuntime).not.toHaveBeenCalled();
  });

  it('reports runtime preparation and readiness failures without raw errors', async () => {
    const prepareFailure = createHarness({ prepareRuntimeFailure: true });
    const readinessFailure = createHarness({ runtimeReady: false });

    await expect(runHarness(prepareFailure)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'runtime',
      runtime: { prepared: false, closed: false },
      auth: { started: false },
    });
    await expect(runHarness(readinessFailure)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'runtime',
      runtime: { prepared: true, closed: true },
      auth: { started: false },
    });
    expect(JSON.stringify(await runHarness(prepareFailure))).not.toContain(
      'credential=',
    );
  });

  it('requires automatic moderation allow before delivery preparation', async () => {
    const harness = createHarness({
      moderationEvidence: {
        ...passingModeration(),
        decision: 'review_required',
      },
    });

    await expect(runHarness(harness)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'moderation',
      runtime: { closed: true },
      moderation: { decision: 'review_required' },
      preparation: { started: false, outcome: 'not_run' },
      recovery: { started: false },
    });
    expect(
      harness.deliveryAdapter.prepareOwnedRecoveryLease,
    ).not.toHaveBeenCalled();
    expect(harness.dependencies.runRecovery).not.toHaveBeenCalled();
  });

  it.each([
    [{ preparationFailure: true }, 'preparation'],
    [{ waitFailure: true }, 'preparation'],
    [{ recoveryFailure: true }, 'recovery'],
  ] as const)(
    'reports bounded %s failure and still closes',
    async (options, stage) => {
      const harness = createHarness(options);

      const evidence = await runHarness(harness);

      expect(evidence).toMatchObject({
        outcome: 'failed',
        failureStage: stage,
        runtime: { closed: true },
        auth: { accountDeleted: true, sessionRevocationVerified: true },
        media: { assetDeleted: true },
      });
      expect(JSON.stringify(evidence)).not.toMatch(/token=|object-key=/);
    },
  );

  it('reports auth cleanup failure before media stages', async () => {
    const harness = createHarness({ authPassed: false });

    await expect(runHarness(harness)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'auth',
      runtime: { closed: true },
      auth: {
        outcome: 'failed',
        accountDeleted: false,
        sessionRevocationVerified: false,
      },
      media: { started: false },
    });
  });

  it('makes resource-close failure the final bounded failure stage', async () => {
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
