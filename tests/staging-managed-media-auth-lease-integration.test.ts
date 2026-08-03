import { describe, expect, it, vi } from 'vitest';

import { createStagingSyntheticAuthLeaseProvider } from '../src/operations/staging-auth-session-lease.js';
import type {
  StagingAuthSmokeRequest,
  StagingAuthSmokeResponse,
  StagingAuthSmokeTransport,
} from '../src/operations/staging-auth-smoke-scenario.js';
import {
  runStagingManagedMediaComposition,
  type StagingManagedMediaCompositionDependencies,
} from '../src/operations/staging-managed-media-composition.js';
import type {
  StagingManagedMediaSmokeAdapter,
  StagingManagedMediaSmokeEvidence,
} from '../src/operations/staging-managed-media-smoke-contracts.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const backendSha = 'd'.repeat(40);
const fixtureNamespace = 'synthetic-media-composition-2026-08-03';
const secrets = {
  email: `${fixtureNamespace}@example.test`,
  password: 'Synthetic-only-password-2026!',
  deviceName: `${fixtureNamespace}-ios`,
  platform: 'ios',
  appVersion: '1.0.0-staging',
};

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'media-composition-2026-08-03',
  exactBackendSha: backendSha,
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: fixtureNamespace,
  requestTimeoutMs: 1_000,
  maxSteps: 2,
  capabilitiesMustRemainDisabled: true,
  steps: [
    {
      id: 'health',
      method: 'GET',
      path: '/health',
      expectedStatuses: [200],
    },
    {
      id: 'capabilities-disabled',
      method: 'GET',
      path: '/v1/capabilities',
      expectedStatuses: [200],
      verification: 'capabilities_disabled',
    },
  ],
};

const ids = {
  user: '11111111-1111-4111-8111-111111111111',
  device: '22222222-2222-4222-8222-222222222222',
  session: '33333333-3333-4333-8333-333333333333',
};

const timestamp = '2026-08-03T10:00:00.000Z';

const createAuthResponse = (suffix: string) => ({
  user: {
    id: ids.user,
    email: secrets.email,
    displayName: null,
    avatarUrl: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  device: {
    id: ids.device,
    userId: ids.user,
    deviceName: secrets.deviceName,
    platform: secrets.platform,
    appVersion: secrets.appVersion,
    lastSeenAt: timestamp,
  },
  session: {
    id: ids.session,
    userId: ids.user,
    deviceId: ids.device,
    expiresAt: '2026-09-03T10:00:00.000Z',
    revokedAt: null,
  },
  accessToken: `access-${suffix}-${'a'.repeat(48)}`,
  refreshToken: `refresh-${suffix}-${'b'.repeat(48)}`,
  tokenType: 'Bearer' as const,
});

const toMeResponse = (auth: ReturnType<typeof createAuthResponse>) => ({
  user: auth.user,
  device: auth.device,
  session: auth.session,
});

const createAuthTransport = (events: string[]): StagingAuthSmokeTransport => {
  const registered = createAuthResponse('registered');
  const refreshed = createAuthResponse('refreshed');
  const responses: StagingAuthSmokeResponse[] = [
    { status: 200, body: registered },
    { status: 200, body: toMeResponse(registered) },
    { status: 200, body: refreshed },
    { status: 200, body: toMeResponse(refreshed) },
    { status: 200, body: { success: true } },
    { status: 401 },
  ];

  return vi.fn(async (request: StagingAuthSmokeRequest) => {
    events.push(`auth:${new URL(request.url).pathname}`);
    const response = responses.shift();
    if (!response) throw new Error('unexpected auth request');
    return response;
  });
};

const adapter: StagingManagedMediaSmokeAdapter = {
  verifyCapabilitiesDisabled: vi.fn(async () => true),
  createUpload: vi.fn(async () => ({})),
  putSignedUpload: vi.fn(async () => undefined),
  completeUpload: vi.fn(async () => ({})),
  getAsset: vi.fn(async () => ({})),
  deleteAsset: vi.fn(async () => ({})),
};

const mediaEvidence: StagingManagedMediaSmokeEvidence = {
  schemaVersion: 'smart-fitness.staging-managed-media-smoke-evidence.v1',
  targetEnvironment: 'staging',
  changeId: plan.changeId,
  exactBackendSha: plan.exactBackendSha,
  apiHostname: plan.allowedHostname,
  syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
  scenario: 'managed_media_pre_enablement',
  startedAt: timestamp,
  completedAt: timestamp,
  outcome: 'passed',
  capabilitiesRemainedDisabled: true,
  assetDeleted: true,
  replayVerified: true,
  cleanupAttempted: false,
  cleanupSucceeded: true,
  steps: [],
};

describe('managed-media composition with synthetic auth lease', () => {
  it('runs media under the refreshed owner and cleans auth afterward', async () => {
    const events: string[] = [];
    const authLeaseProvider = createStagingSyntheticAuthLeaseProvider({
      secrets,
      transport: createAuthTransport(events),
    });
    const createAdapter = vi.fn((syntheticOwnerId: string) => {
      events.push(`adapter:${syntheticOwnerId}`);
      return adapter;
    });
    const runMediaScenario: NonNullable<
      StagingManagedMediaCompositionDependencies['runMediaScenario']
    > = vi.fn(async () => {
      events.push('media');
      return mediaEvidence;
    });

    const evidence = await runStagingManagedMediaComposition({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      fixture: {
        fixtureId: `${fixtureNamespace}-fixture`,
        idempotencyKey: `${fixtureNamespace}-idempotency`,
        assetType: 'avatar',
        mediaType: 'image/png',
        bytes: new Uint8Array([1]),
        allowedUploadHostname: 'uploads.example.test',
      },
      dependencies: {
        prepareRuntime: vi.fn(async () => ({
          privateObjectStorageReady: true,
          publicCapabilitiesDisabled: true,
          createAdapter,
        })),
        authLeaseProvider,
        runMediaScenario,
      },
    });

    expect(evidence).toMatchObject({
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
      },
    });
    expect(createAdapter).toHaveBeenCalledWith(ids.user);
    expect(runMediaScenario).toHaveBeenCalledTimes(1);
    expect(events).toEqual([
      'auth:/v1/auth/register',
      'auth:/v1/auth/me',
      'auth:/v1/auth/refresh',
      'auth:/v1/auth/me',
      `adapter:${ids.user}`,
      'media',
      'auth:/v1/auth/account',
      'auth:/v1/auth/me',
    ]);

    const serialized = JSON.stringify(evidence);
    for (const forbidden of [
      secrets.email,
      secrets.password,
      ids.user,
      ids.device,
      ids.session,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
