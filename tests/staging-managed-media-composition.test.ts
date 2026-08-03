import { describe, expect, it, vi } from 'vitest';

import {
  runStagingManagedMediaComposition,
  type StagingManagedMediaAuthLeaseProvider,
  type StagingManagedMediaCompositionDependencies,
} from '../src/operations/staging-managed-media-composition.js';
import type { StagingManagedMediaSmokeEvidence } from '../src/operations/staging-managed-media-smoke-contracts.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const backendSha = 'e'.repeat(40);
const fixtureNamespace = 'synthetic-composition-2026';
const syntheticOwnerId = '11111111-1111-4111-8111-111111111111';
const secretAccessToken = `access-${'a'.repeat(64)}`;
const secretEmail = `${fixtureNamespace}@example.test`;
const signedUrl = 'https://signed-upload.example.test/source?signature=private';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'composition-2026-08-03',
  exactBackendSha: backendSha,
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: fixtureNamespace,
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

const fixture = {
  fixtureId: `${fixtureNamespace}-media-1`,
  idempotencyKey: `${fixtureNamespace}-idempotency-1`,
  assetType: 'avatar',
  mediaType: 'image/png',
  bytes: new Uint8Array([137, 80, 78, 71]),
  allowedUploadHostname: 'signed-upload.example.test',
  signedUrl,
};

const passingMediaEvidence = (
  overrides: Partial<StagingManagedMediaSmokeEvidence> = {},
): StagingManagedMediaSmokeEvidence => ({
  schemaVersion: 'smart-fitness.staging-managed-media-smoke-evidence.v1',
  targetEnvironment: 'staging',
  changeId: plan.changeId,
  exactBackendSha: plan.exactBackendSha,
  apiHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: fixtureNamespace,
  scenario: 'managed_media_pre_enablement',
  startedAt: '2026-08-03T10:00:00.000Z',
  completedAt: '2026-08-03T10:00:01.000Z',
  outcome: 'passed',
  capabilitiesRemainedDisabled: true,
  assetDeleted: true,
  replayVerified: true,
  cleanupAttempted: false,
  cleanupSucceeded: false,
  steps: [],
  ...overrides,
});

const createAuthLeaseProvider = ({
  events,
  authOutcome = 'passed',
  accountDeleted = true,
  sessionRevocationVerified = true,
  ownerId = syntheticOwnerId,
}: {
  events: string[];
  authOutcome?: 'passed' | 'failed';
  accountDeleted?: boolean;
  sessionRevocationVerified?: boolean;
  ownerId?: string;
}): StagingManagedMediaAuthLeaseProvider => ({
  async withSyntheticSession(_input, useSession) {
    events.push(`auth:${secretEmail}:${secretAccessToken}`);
    const result = await useSession({ syntheticOwnerId: ownerId });
    events.push('auth_cleanup');
    return {
      auth: {
        outcome: authOutcome,
        accountDeleted,
        sessionRevocationVerified,
      },
      result,
    };
  },
});

const createDependencies = ({
  events,
  runtimeReady = true,
  capabilitiesDisabled = true,
  authLeaseProvider = createAuthLeaseProvider({ events }),
  mediaEvidence = passingMediaEvidence(),
}: {
  events: string[];
  runtimeReady?: boolean;
  capabilitiesDisabled?: boolean;
  authLeaseProvider?: StagingManagedMediaAuthLeaseProvider;
  mediaEvidence?: StagingManagedMediaSmokeEvidence;
}): StagingManagedMediaCompositionDependencies => {
  const adapter = { secretOwner: syntheticOwnerId } as never;
  return {
    prepareRuntime: vi.fn(async () => {
      events.push('runtime');
      return {
        privateObjectStorageReady: runtimeReady,
        publicCapabilitiesDisabled: capabilitiesDisabled,
        createAdapter(ownerId: string) {
          events.push(`adapter:${ownerId}`);
          return adapter;
        },
      };
    }),
    authLeaseProvider,
    runMediaScenario: vi.fn(async ({ adapter: receivedAdapter }) => {
      events.push(`media:${String(receivedAdapter === adapter)}`);
      return mediaEvidence;
    }),
  };
};

const run = (
  dependencies: StagingManagedMediaCompositionDependencies,
  confirmation = stagingSmokeConfirmation(plan),
) =>
  runStagingManagedMediaComposition({
    plan,
    confirmation,
    fixture,
    dependencies,
    now: () => new Date('2026-08-03T10:00:00.000Z'),
  });

describe('staging managed-media composition core', () => {
  it('orders runtime, auth lease, owner adapter, media, and auth cleanup', async () => {
    const events: string[] = [];
    const dependencies = createDependencies({ events });

    const evidence = await run(dependencies);

    expect(evidence.outcome).toBe('passed');
    expect(evidence.runtime).toEqual({
      prepared: true,
      privateObjectStorageReady: true,
      publicCapabilitiesDisabled: true,
    });
    expect(evidence.auth).toEqual({
      started: true,
      outcome: 'passed',
      accountDeleted: true,
      sessionRevocationVerified: true,
    });
    expect(evidence.media).toEqual({
      started: true,
      outcome: 'passed',
      capabilitiesRemainedDisabled: true,
      assetDeleted: true,
      replayVerified: true,
      cleanupAttempted: false,
      cleanupSucceeded: false,
    });
    expect(events).toEqual([
      'runtime',
      `auth:${secretEmail}:${secretAccessToken}`,
      `adapter:${syntheticOwnerId}`,
      'media:true',
      'auth_cleanup',
    ]);

    const serialized = JSON.stringify(evidence);
    for (const forbidden of [
      secretEmail,
      secretAccessToken,
      syntheticOwnerId,
      fixture.idempotencyKey,
      signedUrl,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('rejects mismatched confirmation before runtime or auth access', async () => {
    const events: string[] = [];
    const dependencies = createDependencies({ events });

    await expect(run(dependencies, 'STAGING:wrong')).rejects.toThrow(
      'confirmation',
    );
    expect(events).toEqual([]);
    expect(dependencies.prepareRuntime).not.toHaveBeenCalled();
  });

  it('fails at runtime and does not read auth when storage is unready', async () => {
    const events: string[] = [];
    const dependencies = createDependencies({
      events,
      runtimeReady: false,
    });

    const evidence = await run(dependencies);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.failureStage).toBe('runtime');
    expect(evidence.runtime.privateObjectStorageReady).toBe(false);
    expect(evidence.auth.outcome).toBe('not_run');
    expect(evidence.media.outcome).toBe('not_run');
    expect(events).toEqual(['runtime']);
  });

  it('fails at runtime when a public capability is enabled', async () => {
    const events: string[] = [];
    const dependencies = createDependencies({
      events,
      capabilitiesDisabled: false,
    });

    const evidence = await run(dependencies);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.failureStage).toBe('runtime');
    expect(evidence.runtime.publicCapabilitiesDisabled).toBe(false);
    expect(events).toEqual(['runtime']);
  });

  it('redacts runtime preparation failures', async () => {
    const dependencies: StagingManagedMediaCompositionDependencies = {
      prepareRuntime: vi
        .fn()
        .mockRejectedValue(new Error('secret-provider-configuration')),
      authLeaseProvider: createAuthLeaseProvider({ events: [] }),
    };

    const evidence = await run(dependencies);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.failureStage).toBe('runtime');
    expect(JSON.stringify(evidence)).not.toContain(
      'secret-provider-configuration',
    );
  });

  it('classifies auth lease failures without retaining auth details', async () => {
    const events: string[] = [];
    const dependencies = createDependencies({
      events,
      authLeaseProvider: {
        async withSyntheticSession() {
          throw new Error(`${secretEmail}:${secretAccessToken}`);
        },
      },
    });

    const evidence = await run(dependencies);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.failureStage).toBe('auth');
    expect(evidence.auth).toEqual({
      started: true,
      outcome: 'failed',
      accountDeleted: false,
      sessionRevocationVerified: false,
    });
    expect(evidence.media.outcome).toBe('not_run');
    expect(JSON.stringify(evidence)).not.toContain(secretEmail);
    expect(JSON.stringify(evidence)).not.toContain(secretAccessToken);
  });

  it('fails auth when cleanup or session revocation is incomplete', async () => {
    const events: string[] = [];
    const authLeaseProvider = createAuthLeaseProvider({
      events,
      authOutcome: 'failed',
      accountDeleted: false,
      sessionRevocationVerified: false,
    });
    const dependencies = createDependencies({ events, authLeaseProvider });

    const evidence = await run(dependencies);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.failureStage).toBe('auth');
    expect(evidence.media.outcome).toBe('passed');
  });

  it('preserves media failure summary after successful auth cleanup', async () => {
    const events: string[] = [];
    const dependencies = createDependencies({
      events,
      mediaEvidence: passingMediaEvidence({
        outcome: 'failed',
        assetDeleted: false,
        replayVerified: false,
        cleanupAttempted: true,
        cleanupSucceeded: false,
      }),
    });

    const evidence = await run(dependencies);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.failureStage).toBe('media');
    expect(evidence.auth.outcome).toBe('passed');
    expect(evidence.auth.accountDeleted).toBe(true);
    expect(evidence.media).toMatchObject({
      outcome: 'failed',
      cleanupAttempted: true,
      cleanupSucceeded: false,
    });
  });

  it('rejects an invalid derived owner ID inside the auth boundary', async () => {
    const events: string[] = [];
    const dependencies = createDependencies({
      events,
      authLeaseProvider: createAuthLeaseProvider({
        events,
        ownerId: 'not-a-user-id',
      }),
    });

    const evidence = await run(dependencies);

    expect(evidence.outcome).toBe('failed');
    expect(evidence.failureStage).toBe('auth');
    expect(evidence.media.outcome).toBe('not_run');
    expect(events).toEqual([
      'runtime',
      `auth:${secretEmail}:${secretAccessToken}`,
    ]);
  });
});
