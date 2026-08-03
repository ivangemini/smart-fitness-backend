import { describe, expect, it, vi } from 'vitest';

import type { StagingSyntheticAuthLeaseProvider } from '../src/operations/staging-auth-session-lease.js';
import type { StagingManagedMediaCompositionEvidence } from '../src/operations/staging-managed-media-composition.js';
import type { StagingSmokePlan } from '../src/operations/staging-smoke-runner.js';
import { stagingSmokeConfirmation } from '../src/operations/staging-smoke-runner.js';
import {
  runProviderStagingManagedMediaCli,
  STAGING_MANAGED_MEDIA_CLI_EXIT_CODES,
} from '../src/scripts/provider-staging-managed-media.js';

const namespace = 'synthetic-cli-output';
const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'managed-media-cli-output',
  exactBackendSha: 'f'.repeat(40),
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

const secret = `password=${'x'.repeat(64)}`;
const secrets = {
  email: `${namespace}@example.test`,
  password: secret,
  deviceName: `${namespace}-device`,
  platform: 'ios',
  appVersion: '1.0.0-staging',
};
const manifest = {
  schemaVersion: 'smart-fitness.staging-managed-media-fixture.v1',
  fixtureId: `${namespace}-avatar-1`,
  idempotencyKey: `${namespace}-idempotency-1`,
  assetType: 'avatar',
  mediaType: 'image/png',
  allowedUploadHostname: 'uploads.example.test',
};

const passedEvidence: StagingManagedMediaCompositionEvidence = {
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

const args = [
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
  stagingSmokeConfirmation(plan),
];

const authProvider = {
  withSyntheticSession: vi.fn(),
} as unknown as StagingSyntheticAuthLeaseProvider;

const createDependencies = (
  runComposition: NonNullable<
    Parameters<typeof runProviderStagingManagedMediaCli>[2]
  >['runComposition'],
) => ({
  files: {
    readText: vi.fn(async (path: string) => {
      if (path.endsWith('plan.json')) return JSON.stringify(plan);
      if (path.endsWith('auth.json')) return JSON.stringify(secrets);
      if (path.endsWith('fixture.json')) return JSON.stringify(manifest);
      throw new Error(secret);
    }),
    readBytes: vi.fn(async () => new Uint8Array([137, 80, 78, 71])),
    writeCreateOnly: vi.fn(async () => undefined),
  },
  createAuthLeaseProvider: vi.fn(() => authProvider),
  runComposition,
});

const createStreams = () => {
  const stdout = { write: vi.fn() };
  const stderr = { write: vi.fn() };
  return { stdout, stderr };
};

describe('provider staging managed-media CLI', () => {
  it('prints only a fixed passing summary', async () => {
    const streams = createStreams();
    const exitCode = await runProviderStagingManagedMediaCli(
      args,
      {},
      createDependencies(async () => passedEvidence),
      streams,
    );

    expect(exitCode).toBe(STAGING_MANAGED_MEDIA_CLI_EXIT_CODES.success);
    const output = String(streams.stdout.write.mock.calls[0]?.[0]);
    expect(JSON.parse(output)).toEqual({
      commandSchemaVersion: 1,
      scenario: 'managed_media_staging_composition',
      targetEnvironment: 'staging',
      outcome: 'passed',
      runtimePrepared: true,
      authOutcome: 'passed',
      mediaOutcome: 'passed',
    });
    expect(output).not.toContain(secret);
    expect(output).not.toContain('/private/');
    expect(streams.stderr.write).not.toHaveBeenCalled();
  });

  it('returns a scenario failure code without raw evidence fields', async () => {
    const streams = createStreams();
    const failedEvidence: StagingManagedMediaCompositionEvidence = {
      ...passedEvidence,
      outcome: 'failed',
      failureStage: 'runtime',
      runtime: {
        prepared: false,
        privateObjectStorageReady: false,
        publicCapabilitiesDisabled: false,
      },
      auth: {
        started: false,
        outcome: 'not_run',
        accountDeleted: false,
        sessionRevocationVerified: false,
      },
      media: {
        started: false,
        outcome: 'not_run',
        capabilitiesRemainedDisabled: false,
        assetDeleted: false,
        replayVerified: false,
        cleanupAttempted: false,
        cleanupSucceeded: false,
      },
    };

    const exitCode = await runProviderStagingManagedMediaCli(
      args,
      {},
      createDependencies(async () => failedEvidence),
      streams,
    );
    expect(exitCode).toBe(
      STAGING_MANAGED_MEDIA_CLI_EXIT_CODES.scenarioFailed,
    );
    expect(String(streams.stdout.write.mock.calls[0]?.[0])).toContain(
      '"failureStage":"runtime"',
    );
  });

  it('redacts thrown errors and returns deterministic failure codes', async () => {
    const streams = createStreams();
    const exitCode = await runProviderStagingManagedMediaCli(
      args,
      {},
      createDependencies(async () => {
        throw new Error(secret);
      }),
      streams,
    );

    expect(exitCode).toBe(STAGING_MANAGED_MEDIA_CLI_EXIT_CODES.failed);
    const output = String(streams.stderr.write.mock.calls[0]?.[0]);
    expect(output).toContain('"code":"execution_failed"');
    expect(output).not.toContain(secret);
    expect(streams.stdout.write).not.toHaveBeenCalled();
  });

  it('uses the invalid-argument exit code for malformed commands', async () => {
    const streams = createStreams();
    const exitCode = await runProviderStagingManagedMediaCli(
      ['--plan'],
      {},
      {},
      streams,
    );

    expect(exitCode).toBe(
      STAGING_MANAGED_MEDIA_CLI_EXIT_CODES.invalidArguments,
    );
    expect(String(streams.stderr.write.mock.calls[0]?.[0])).toContain(
      '"code":"invalid_arguments"',
    );
  });
});
