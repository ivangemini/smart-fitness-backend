import { describe, expect, it, vi } from 'vitest';

import { createStagingSyntheticAuthLeaseProvider } from '../src/operations/staging-auth-session-lease.js';
import type {
  StagingAuthSmokeRequest,
  StagingAuthSmokeResponse,
  StagingAuthSmokeTransport,
} from '../src/operations/staging-auth-smoke-scenario.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const backendSha = 'c'.repeat(40);
const fixtureNamespace = 'synthetic-auth-lease-2026-08-03';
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
  changeId: 'auth-lease-2026-08-03',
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

const createTransport = (
  responses: StagingAuthSmokeResponse[],
  events: string[] = [],
): StagingAuthSmokeTransport => {
  const queue = [...responses];
  return vi.fn(async (request: StagingAuthSmokeRequest) => {
    events.push(`transport:${new URL(request.url).pathname}`);
    const response = queue.shift();
    if (!response) throw new Error('unexpected request');
    return response;
  });
};

const successfulResponses = (): StagingAuthSmokeResponse[] => {
  const registered = createAuthResponse('registered');
  const refreshed = createAuthResponse('refreshed');
  return [
    { status: 200, body: registered },
    { status: 200, body: toMeResponse(registered) },
    { status: 200, body: refreshed },
    { status: 200, body: toMeResponse(refreshed) },
    { status: 200, body: { success: true } },
    { status: 401 },
  ];
};

describe('staging synthetic auth session lease', () => {
  it('exposes only the refreshed synthetic owner inside the callback', async () => {
    const events: string[] = [];
    const transport = createTransport(successfulResponses(), events);
    const provider = createStagingSyntheticAuthLeaseProvider({
      secrets,
      transport,
    });

    const result = await provider.withSyntheticSession(
      { plan, confirmation: stagingSmokeConfirmation(plan) },
      async (lease) => {
        events.push('callback');
        expect(lease).toEqual({ syntheticOwnerId: ids.user });
        expect(Object.keys(lease)).toEqual(['syntheticOwnerId']);
        expect(Object.isFrozen(lease)).toBe(true);
        return { scenario: 'composed', outcome: 'passed' as const };
      },
    );

    expect(result).toEqual({
      auth: {
        outcome: 'passed',
        accountDeleted: true,
        sessionRevocationVerified: true,
      },
      callback: { started: true, outcome: 'passed' },
      result: { scenario: 'composed', outcome: 'passed' },
    });
    expect(events).toEqual([
      'transport:/v1/auth/register',
      'transport:/v1/auth/me',
      'transport:/v1/auth/refresh',
      'transport:/v1/auth/me',
      'callback',
      'transport:/v1/auth/account',
      'transport:/v1/auth/me',
    ]);

    const serialized = JSON.stringify(result);
    for (const forbidden of [
      secrets.email,
      secrets.password,
      createAuthResponse('registered').accessToken,
      createAuthResponse('registered').refreshToken,
      ids.user,
      ids.device,
      ids.session,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('deletes the account and verifies revocation after callback failure', async () => {
    const transport = createTransport(successfulResponses());
    const provider = createStagingSyntheticAuthLeaseProvider({
      secrets,
      transport,
    });
    const callbackSecret = `callback-token=${'x'.repeat(64)}`;

    const result = await provider.withSyntheticSession(
      { plan, confirmation: stagingSmokeConfirmation(plan) },
      async () => {
        throw new Error(callbackSecret);
      },
    );

    expect(result).toEqual({
      auth: {
        outcome: 'passed',
        accountDeleted: true,
        sessionRevocationVerified: true,
      },
      callback: { started: true, outcome: 'failed' },
    });
    expect(vi.mocked(transport)).toHaveBeenCalledTimes(6);
    expect(JSON.stringify(result)).not.toContain(callbackSecret);
  });

  it('returns callback output but fails auth when cleanup is incomplete', async () => {
    const responses = successfulResponses();
    responses[4] = { status: 503 };
    const transport = createTransport(responses);
    const provider = createStagingSyntheticAuthLeaseProvider({
      secrets,
      transport,
    });

    const result = await provider.withSyntheticSession(
      { plan, confirmation: stagingSmokeConfirmation(plan) },
      async () => ({ safeResult: true }),
    );

    expect(result).toEqual({
      auth: {
        outcome: 'failed',
        accountDeleted: false,
        sessionRevocationVerified: false,
      },
      callback: { started: true, outcome: 'passed' },
      result: { safeResult: true },
    });
    expect(vi.mocked(transport)).toHaveBeenCalledTimes(5);
  });

  it('does not expose an owner when refreshed identity validation fails', async () => {
    const registered = createAuthResponse('registered');
    const malformedRefresh = {
      ...createAuthResponse('refresh'),
      accessToken: 'too-short',
    };
    const transport = createTransport([
      { status: 200, body: registered },
      { status: 200, body: toMeResponse(registered) },
      { status: 200, body: malformedRefresh },
    ]);
    const callback = vi.fn(async () => ({ shouldNotRun: true }));
    const provider = createStagingSyntheticAuthLeaseProvider({
      secrets,
      transport,
    });

    const result = await provider.withSyntheticSession(
      { plan, confirmation: stagingSmokeConfirmation(plan) },
      callback,
    );

    expect(result).toEqual({
      auth: {
        outcome: 'failed',
        accountDeleted: false,
        sessionRevocationVerified: false,
      },
      callback: { started: false, outcome: 'not_run' },
    });
    expect(callback).not.toHaveBeenCalled();
  });

  it('rejects invalid confirmation before transport or callback access', async () => {
    const transport = vi.fn<StagingAuthSmokeTransport>();
    const callback = vi.fn(async () => ({ shouldNotRun: true }));
    const provider = createStagingSyntheticAuthLeaseProvider({
      secrets,
      transport,
    });

    await expect(
      provider.withSyntheticSession(
        { plan, confirmation: 'STAGING:wrong' },
        callback,
      ),
    ).rejects.toThrow('confirmation');
    expect(transport).not.toHaveBeenCalled();
    expect(callback).not.toHaveBeenCalled();
  });
});
