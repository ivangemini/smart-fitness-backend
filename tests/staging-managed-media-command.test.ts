import { describe, expect, it, vi } from 'vitest';

import type { StagingSyntheticAuthLeaseProvider } from '../src/operations/staging-auth-session-lease.js';
import {
  runStagingManagedMediaCommand,
  type StagingManagedMediaCommandFilePort,
} from '../src/operations/staging-managed-media-command.js';
import {
  runStagingManagedMediaComposition,
  type StagingManagedMediaCompositionEvidence,
  type StagingManagedMediaRuntime,
} from '../src/operations/staging-managed-media-composition.js';
import type { StagingSmokePlan } from '../src/operations/staging-smoke-runner.js';
import { stagingSmokeConfirmation } from '../src/operations/staging-smoke-runner.js';

const backendSha = 'd'.repeat(40);
const namespace = 'synthetic-cli-2026-08-03';
const ownerId = '11111111-1111-4111-8111-111111111111';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'managed-media-cli-2026-08-03',
  exactBackendSha: backendSha,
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

const secrets = {
  email: `${namespace}@example.test`,
  password: 'Synthetic-password-2026!',
  deviceName: `${namespace}-ios`,
  platform: 'ios',
  appVersion: '1.0.0-staging',
};

const manifest = {
  schemaVersion: 'smart-fitness.staging-managed-media-fixture.v1',
  fixtureId: `${namespace}-avatar-1`,
  idempotencyKey: `${namespace}-avatar-idempotency-1`,
  assetType: 'avatar',
  mediaType: 'image/png',
  allowedUploadHostname: 'uploads.example.test',
};

const evidence: StagingManagedMediaCompositionEvidence = {
  schemaVersion: 'smart-fitness.staging-managed-media-composition-evidence.v1',
  targetEnvironment: 'staging',
  changeId: plan.changeId,
  exactBackendSha: plan.exactBackendSha,
  apiHostname: plan.allowedHostname,
  syntheticFixtureNamespace: namespace,
  scenario: 'managed_media_staging_composition',
  startedAt: '2026-08-03T10:00:00.000Z',
  completedAt: '2026-08-03T10:00:01.000Z',
  outcome: 'passed',
  runtime: {
    prepared: true,
    privateObjectStorageReady: true,
    publicCapabilitiesDisabled: true,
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
    capabilitiesRemainedDisabled: true,
    assetDeleted: true,
    replayVerified: true,
    cleanupAttempted: false,
    cleanupSucceeded: false,
  },
};

const commandArgs = (
  confirmation = stagingSmokeConfirmation(plan),
): string[] => [
  '--plan',
  '/private/plan.json',
  '--auth-secrets',
  '/private/auth.json',
  '--fixture-manifest',
  '/private/fixture.json',
  '--fixture-bytes',
  '/private/fixture.png',
  '--evidence',
  '/private/evidence.json',
  '--confirm',
  confirmation,
];

const createFiles = (events: string[]): StagingManagedMediaCommandFilePort => ({
  readText: vi.fn(async (path) => {
    if (path.endsWith('plan.json')) {
      events.push('read:plan');
      return JSON.stringify(plan);
    }
    if (path.endsWith('auth.json')) {
      events.push('read:auth');
      return JSON.stringify(secrets);
    }
    if (path.endsWith('fixture.json')) {
      events.push('read:manifest');
      return JSON.stringify(manifest);
    }
    throw new Error('unexpected text file');
  }),
  readBytes: vi.fn(async () => {
    events.push('read:bytes');
    return new Uint8Array([137, 80, 78, 71]);
  }),
  writeCreateOnly: vi.fn(async (_path, content) => {
    events.push('write:evidence');
    expect(content).toContain('managed_media_staging_composition');
    expect(content).not.toContain(secrets.password);
    expect(content).not.toContain(ownerId);
  }),
});

const createAuthProvider = (
  events: string[],
): StagingSyntheticAuthLeaseProvider => {
  const withSyntheticSession: StagingSyntheticAuthLeaseProvider['withSyntheticSession'] =
    async (_input, useSession) => {
      events.push('auth:start');
      const result = await useSession({ syntheticOwnerId: ownerId });
      events.push('auth:complete');
      return {
        auth: {
          outcome: 'passed',
          accountDeleted: true,
          sessionRevocationVerified: true,
        },
        callback: { started: true, outcome: 'passed' },
        result,
      };
    };
  return { withSyntheticSession };
};

const runtime: StagingManagedMediaRuntime = {
  privateObjectStorageReady: true,
  publicCapabilitiesDisabled: true,
  createAdapter: vi.fn(() => ({
    verifyCapabilitiesDisabled: vi.fn(async () => true),
    createUpload: vi.fn(async () => ({})),
    putSignedUpload: vi.fn(async () => undefined),
    completeUpload: vi.fn(async () => ({})),
    getAsset: vi.fn(async () => ({})),
    deleteAsset: vi.fn(async () => ({})),
  })),
};

describe('staging managed-media command', () => {
  it('validates confirmation before secrets, fixture, env, or runtime access', async () => {
    const events: string[] = [];
    const files = createFiles(events);
    const createRuntimeResources = vi.fn();

    await expect(
      runStagingManagedMediaCommand(
        commandArgs('INVALID'),
        {},
        {
          files,
          createRuntimeResources,
        },
      ),
    ).rejects.toMatchObject({
      kind: 'invalid_arguments',
    });

    expect(events).toEqual(['read:plan']);
    expect(createRuntimeResources).not.toHaveBeenCalled();
  });

  it('loads bounded inputs, runs composition, closes resources, then writes evidence', async () => {
    const events: string[] = [];
    const files = createFiles(events);
    const close = vi.fn(async () => {
      events.push('runtime:close');
    });
    const createRuntimeResources = vi.fn(async () => {
      events.push('runtime:create');
      return { runtime, close };
    });
    const createAuthLeaseProvider = vi.fn((input: unknown) => {
      events.push('auth:provider');
      expect(input).toEqual(secrets);
      return createAuthProvider(events);
    });
    const runComposition: typeof runStagingManagedMediaComposition = async (
      input,
    ) => {
      events.push('composition:start');
      const prepared = await input.dependencies.prepareRuntime(plan);
      expect(prepared).toBe(runtime);
      await input.dependencies.authLeaseProvider.withSyntheticSession(
        { plan, confirmation: stagingSmokeConfirmation(plan) },
        async () => {
          events.push('composition:callback');
          return { safe: true };
        },
      );
      events.push('composition:complete');
      return evidence;
    };

    await expect(
      runStagingManagedMediaCommand(
        commandArgs(),
        { SECRET: 'not-read-early' },
        {
          files,
          createRuntimeResources,
          createAuthLeaseProvider,
          runComposition,
        },
      ),
    ).resolves.toEqual(evidence);

    expect(events).toEqual([
      'read:plan',
      'read:auth',
      'read:manifest',
      'read:bytes',
      'auth:provider',
      'composition:start',
      'runtime:create',
      'auth:start',
      'composition:callback',
      'auth:complete',
      'composition:complete',
      'runtime:close',
      'write:evidence',
    ]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes runtime resources when composition fails and emits no evidence', async () => {
    const events: string[] = [];
    const files = createFiles(events);
    const close = vi.fn(async () => {
      events.push('runtime:close');
    });
    const writeCreateOnly = vi.mocked(files.writeCreateOnly);

    await expect(
      runStagingManagedMediaCommand(
        commandArgs(),
        {},
        {
          files,
          createRuntimeResources: async () => ({ runtime, close }),
          createAuthLeaseProvider: () => createAuthProvider(events),
          runComposition: async (input) => {
            await input.dependencies.prepareRuntime(plan);
            throw new Error(`token=${'x'.repeat(64)}`);
          },
        },
      ),
    ).rejects.toMatchObject({
      kind: 'execution_failed',
    });

    expect(close).toHaveBeenCalledTimes(1);
    expect(writeCreateOnly).not.toHaveBeenCalled();
  });

  it('rejects a fixture outside the confirmed synthetic namespace before runtime', async () => {
    const events: string[] = [];
    const files = createFiles(events);
    vi.mocked(files.readText).mockImplementation(async (path) => {
      if (path.endsWith('plan.json')) return JSON.stringify(plan);
      if (path.endsWith('auth.json')) return JSON.stringify(secrets);
      if (path.endsWith('fixture.json')) {
        return JSON.stringify({
          ...manifest,
          fixtureId: 'synthetic-other-avatar-1',
        });
      }
      throw new Error('unexpected file');
    });
    const createRuntimeResources = vi.fn();

    await expect(
      runStagingManagedMediaCommand(
        commandArgs(),
        {},
        {
          files,
          createRuntimeResources,
        },
      ),
    ).rejects.toMatchObject({
      kind: 'invalid_arguments',
    });
    expect(createRuntimeResources).not.toHaveBeenCalled();
  });
});
