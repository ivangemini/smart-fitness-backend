import { describe, expect, it, vi } from 'vitest';

import type {
  StagingSyntheticAuthLeaseProvider,
  StagingSyntheticAuthLeaseResult,
} from '../src/operations/staging-auth-session-lease.js';
import {
  runStagingManagedMediaModerationComposition,
  StagingManagedMediaModerationCompositionError,
  type StagingManagedMediaModerationCompositionDependencies,
} from '../src/operations/staging-managed-media-moderation-composition.js';
import type { StagingManagedMediaModerationProcessingEvidence } from '../src/operations/staging-managed-media-moderation-processing.js';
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
const timestamp = '2026-08-03T19:00:00.000Z';
const namespace = 'synthetic-moderation-runtime-composition';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'moderation-runtime-composition-2026-08-03',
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

const passingModeration =
  (): StagingManagedMediaModerationProcessingEvidence =>
    ({
      outcome: 'passed',
      capabilitiesRemainedDisabled: true,
      processingVerified: true,
      replayVerified: true,
      ownerReadVerified: true,
      decision: 'allow',
    }) as StagingManagedMediaModerationProcessingEvidence;

const createHarness = (options?: {
  runtimeReady?: boolean;
  prepareFailure?: boolean;
  authPassed?: boolean;
  mediaEvidence?: StagingManagedMediaSmokeEvidence;
  mediaCallbackPassed?: boolean;
  moderationEvidence?: StagingManagedMediaModerationProcessingEvidence;
  closeFailure?: boolean;
}) => {
  const events: string[] = [];
  const uploadAdapter = { kind: 'upload-adapter' } as never;
  const moderationAdapter = { kind: 'moderation-adapter' } as never;
  const close = vi.fn(async () => {
    events.push('close');
    if (options?.closeFailure) throw new Error(`secret=${'x'.repeat(64)}`);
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
  const moderationEvidence =
    options?.moderationEvidence ?? passingModeration();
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

  const dependencies: StagingManagedMediaModerationCompositionDependencies = {
    prepareRuntime: vi.fn(async () => {
      events.push('runtime');
      if (options?.prepareFailure) {
        throw new Error(`token=${'y'.repeat(64)}`);
      }
      return resources;
    }),
    createQuarantineLeaseProvider: vi.fn((input) => {
      events.push('quarantine-provider');
      expect(input.adapter).toBe(uploadAdapter);
      return quarantineProvider;
    }),
    runModerationProcessing: vi.fn(async (input) => {
      events.push('process');
      expect(input.syntheticOwnerId).toBe(ownerId);
      expect(input.lease.assetId).toBe(assetId);
      expect(input.adapter).toBe(moderationAdapter);
      return moderationEvidence;
    }),
  };

  return {
    resources,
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
  runStagingManagedMediaModerationComposition({
    plan,
    confirmation,
    fixture,
    authLeaseProvider: harness.authLeaseProvider,
    env: { PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY: 'not-retained' },
    dependencies: harness.dependencies,
    now: () => new Date(timestamp),
    monotonicNow: () => 100,
  });

describe('staging managed-media moderation runtime composition', () => {
  it('composes one configured runtime through auth, quarantine, moderation, and close', async () => {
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
        capabilitiesRemainedDisabled: true,
        processingVerified: true,
        replayVerified: true,
        ownerReadVerified: true,
        decision: 'allow',
      },
    });
    expect(harness.events).toEqual([
      'runtime',
      'auth',
      `upload:${ownerId}`,
      'quarantine-provider',
      'quarantine',
      `moderation:${ownerId}`,
      'process',
      'close',
    ]);
    expect(harness.close).toHaveBeenCalledTimes(1);

    const serialized = JSON.stringify(evidence);
    expect(serialized).not.toContain(ownerId);
    expect(serialized).not.toContain(assetId);
    expect(serialized).not.toContain(fixture.allowedUploadHostname);
    expect(serialized).not.toContain('PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY');
  });

  it('rejects invalid confirmation before runtime preparation', async () => {
    const harness = createHarness();

    await expect(runHarness(harness, 'invalid')).rejects.toBeInstanceOf(
      StagingManagedMediaModerationCompositionError,
    );
    expect(harness.dependencies.prepareRuntime).not.toHaveBeenCalled();
    expect(harness.close).not.toHaveBeenCalled();
  });

  it('reports runtime preparation failure without leaking raw errors', async () => {
    const harness = createHarness({ prepareFailure: true });

    const evidence = await runHarness(harness);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'runtime',
      runtime: { prepared: false, closed: false },
      auth: { started: false, outcome: 'not_run' },
      media: { started: false, outcome: 'not_run' },
      moderation: { started: false, outcome: 'not_run' },
    });
    expect(JSON.stringify(evidence)).not.toContain('token=');
  });

  it('fails closed on runtime readiness and still closes resources', async () => {
    const harness = createHarness({ runtimeReady: false });

    const evidence = await runHarness(harness);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'runtime',
      runtime: { prepared: true, closed: true },
      auth: { started: false },
    });
    expect(harness.close).toHaveBeenCalledTimes(1);
  });

  it('reports synthetic auth cleanup failure after closing resources', async () => {
    const harness = createHarness({ authPassed: false });

    const evidence = await runHarness(harness);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'auth',
      runtime: { closed: true },
      auth: {
        started: true,
        outcome: 'failed',
        accountDeleted: false,
        sessionRevocationVerified: false,
      },
      media: { started: false },
    });
  });

  it('distinguishes quarantine/media failure from moderation failure', async () => {
    const mediaHarness = createHarness({
      mediaEvidence: {
        ...passingMedia(),
        outcome: 'failed',
        assetDeleted: false,
      },
      mediaCallbackPassed: false,
    });
    const moderationHarness = createHarness({
      moderationEvidence: {
        ...passingModeration(),
        outcome: 'failed',
        replayVerified: false,
      },
    });

    await expect(runHarness(mediaHarness)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'media',
      runtime: { closed: true },
    });
    await expect(runHarness(moderationHarness)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'moderation',
      runtime: { closed: true },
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
