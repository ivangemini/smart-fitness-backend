import { describe, expect, it, vi } from 'vitest';

import {
  runStagingAuthSmokeScenario,
  type StagingAuthSmokeResponse,
  type StagingAuthSmokeTransport,
} from '../src/operations/staging-auth-smoke-scenario.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const backendSha = 'b'.repeat(40);
const fixtureNamespace = 'synthetic-release-2026-08-03';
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
  changeId: 'release-2026-08-03',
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

const responseSequence = (
  responses: StagingAuthSmokeResponse[],
): StagingAuthSmokeTransport => {
  const queue = [...responses];
  return vi.fn(async () => {
    const response = queue.shift();
    if (!response) throw new Error('unexpected request');
    return response;
  });
};

describe('staging auth smoke scenario', () => {
  it('keeps credentials and dynamic identifiers out of passing evidence', async () => {
    const registered = createAuthResponse('registered');
    const refreshed = createAuthResponse('refreshed');
    const transport = responseSequence([
      { status: 200, body: registered },
      { status: 200, body: toMeResponse(registered) },
      { status: 200, body: refreshed },
      { status: 200, body: toMeResponse(refreshed) },
      { status: 200, body: { success: true } },
      { status: 401 },
    ]);

    const evidence = await runStagingAuthSmokeScenario({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      secrets,
      transport,
    });

    expect(evidence.outcome).toBe('passed');
    expect(evidence.accountDeleted).toBe(true);
    expect(evidence.sessionRevocationVerified).toBe(true);
    expect(evidence.steps.map((step) => step.id)).toEqual([
      'register',
      'me_registered',
      'refresh',
      'me_refreshed',
      'delete_account',
      'verify_session_revoked',
    ]);

    const serialized = JSON.stringify(evidence);
    for (const forbidden of [
      secrets.email,
      secrets.password,
      registered.accessToken,
      registered.refreshToken,
      refreshed.accessToken,
      refreshed.refreshToken,
      ids.user,
      ids.device,
      ids.session,
    ]) {
      expect(serialized).not.toContain(forbidden);
    }

    const calls = vi.mocked(transport).mock.calls.map(([request]) => request);
    expect(calls[2]?.body).toEqual({ refreshToken: registered.refreshToken });
    expect(calls[3]?.headers).toEqual({
      authorization: `Bearer ${refreshed.accessToken}`,
    });
    expect(calls[4]?.body).toEqual({ password: secrets.password });
    expect(calls[5]?.headers).toEqual({
      authorization: `Bearer ${refreshed.accessToken}`,
    });
  });

  it('logs in and cleans up a synthetic account left by a prior run', async () => {
    const loggedIn = createAuthResponse('login');
    const refreshed = createAuthResponse('refresh');
    const transport = responseSequence([
      { status: 409 },
      { status: 200, body: loggedIn },
      { status: 200, body: toMeResponse(loggedIn) },
      { status: 200, body: refreshed },
      { status: 200, body: toMeResponse(refreshed) },
      { status: 200, body: { success: true } },
      { status: 401 },
    ]);

    const evidence = await runStagingAuthSmokeScenario({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      secrets,
      transport,
    });

    expect(evidence.outcome).toBe('passed');
    expect(evidence.steps.map((step) => step.id)).toEqual([
      'register',
      'login_existing',
      'me_registered',
      'refresh',
      'me_refreshed',
      'delete_account',
      'verify_session_revoked',
    ]);
  });

  it('rejects non-synthetic identity inputs before any request', async () => {
    const transport = vi.fn<StagingAuthSmokeTransport>();

    await expect(
      runStagingAuthSmokeScenario({
        plan,
        confirmation: stagingSmokeConfirmation(plan),
        secrets: {
          ...secrets,
          email: 'real-user@example.test',
        },
        transport,
      }),
    ).rejects.toThrow('synthetic-fixture scoped');

    await expect(
      runStagingAuthSmokeScenario({
        plan,
        confirmation: stagingSmokeConfirmation(plan),
        secrets: {
          ...secrets,
          deviceName: 'personal-iphone',
        },
        transport,
      }),
    ).rejects.toThrow('synthetic-fixture scoped');

    expect(transport).not.toHaveBeenCalled();
  });

  it('rejects a mismatched confirmation before parsing or sending secrets', async () => {
    const transport = vi.fn<StagingAuthSmokeTransport>();

    await expect(
      runStagingAuthSmokeScenario({
        plan,
        confirmation: 'STAGING:wrong',
        secrets,
        transport,
      }),
    ).rejects.toThrow('confirmation');
    expect(transport).not.toHaveBeenCalled();
  });

  it('fails closed on a malformed auth response without retaining it', async () => {
    const malformed = {
      ...createAuthResponse('malformed'),
      accessToken: 'too-short',
      providerMessage: 'secret provider detail',
    };
    const transport = responseSequence([{ status: 200, body: malformed }]);

    const evidence = await runStagingAuthSmokeScenario({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      secrets,
      transport,
    });

    expect(evidence.outcome).toBe('failed');
    expect(evidence.accountDeleted).toBe(false);
    expect(evidence.steps).toEqual([
      expect.objectContaining({
        id: 'register',
        outcome: 'failed',
        failureCategory: 'invalid_response',
      }),
    ]);
    expect(JSON.stringify(evidence)).not.toContain('secret provider detail');
  });

  it('fails closed when the returned account identity does not match', async () => {
    const mismatch = createAuthResponse('mismatch');
    mismatch.user.email = 'other-synthetic@example.test';
    const transport = responseSequence([{ status: 200, body: mismatch }]);

    const evidence = await runStagingAuthSmokeScenario({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      secrets,
      transport,
    });

    expect(evidence.outcome).toBe('failed');
    expect(evidence.steps[0]).toMatchObject({
      id: 'register',
      outcome: 'failed',
      failureCategory: 'identity_mismatch',
    });
    expect(JSON.stringify(evidence)).not.toContain('other-synthetic');
  });

  it('redacts transport failures and stops immediately', async () => {
    const transport = vi
      .fn<StagingAuthSmokeTransport>()
      .mockRejectedValue(new Error(`token=${'x'.repeat(64)}`));

    const evidence = await runStagingAuthSmokeScenario({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      secrets,
      transport,
    });

    expect(evidence.outcome).toBe('failed');
    expect(evidence.steps).toEqual([
      expect.objectContaining({
        id: 'register',
        status: null,
        outcome: 'failed',
        failureCategory: 'transport',
      }),
    ]);
    expect(JSON.stringify(evidence)).not.toContain('token=');
  });

  it('does not continue after an unexpected status', async () => {
    const transport = responseSequence([{ status: 503 }]);

    const evidence = await runStagingAuthSmokeScenario({
      plan,
      confirmation: stagingSmokeConfirmation(plan),
      secrets,
      transport,
    });

    expect(evidence.outcome).toBe('failed');
    expect(evidence.steps).toEqual([
      expect.objectContaining({
        id: 'register',
        status: 503,
        outcome: 'failed',
        failureCategory: 'unexpected_status',
      }),
    ]);
    expect(vi.mocked(transport)).toHaveBeenCalledTimes(1);
  });
});
