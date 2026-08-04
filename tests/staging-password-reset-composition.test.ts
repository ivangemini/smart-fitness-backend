import { describe, expect, it, vi } from 'vitest';

import {
  runStagingPasswordResetComposition,
  StagingPasswordResetCompositionError,
  type StagingPasswordResetAdapter,
  type StagingPasswordResetSessionLease,
} from '../src/operations/staging-password-reset-composition.js';
import {
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from '../src/operations/staging-smoke-runner.js';

const plan: StagingSmokePlan = {
  schemaVersion: 'smart-fitness.staging-smoke-plan.v1',
  targetEnvironment: 'staging',
  changeId: 'password-reset-2026-08-04',
  exactBackendSha: 'a'.repeat(40),
  apiBaseUrl: 'https://staging-api.example.test',
  allowedHostname: 'staging-api.example.test',
  syntheticFixtureNamespace: 'synthetic-password-reset',
  requestTimeoutMs: 5_000,
  maxSteps: 1,
  capabilitiesMustRemainDisabled: true,
  steps: [
    {
      id: 'capabilities',
      method: 'GET',
      path: '/v1/capabilities',
      expectedStatuses: [200],
      verification: 'capabilities_disabled',
    },
  ],
};

const oldSession: StagingPasswordResetSessionLease = {
  accessToken: 'old-access-'.padEnd(64, 'a'),
  refreshToken: 'old-refresh-'.padEnd(64, 'b'),
};

const newSession: StagingPasswordResetSessionLease = {
  accessToken: 'new-access-'.padEnd(64, 'c'),
  refreshToken: 'new-refresh-'.padEnd(64, 'd'),
};

const resetToken = 'reset-token-'.padEnd(64, 'e');

const createAdapter = (): StagingPasswordResetAdapter => ({
  verifyCapabilitiesDisabled: vi.fn(async () => true),
  verifySendOnlyDeliveryReady: vi.fn(async () => true),
  verifySyntheticFixtureScope: vi.fn(async () => true),
  registerSyntheticAccount: vi.fn(async () => oldSession),
  verifySessionActive: vi.fn(async () => true),
  requestResetAndCaptureDelivery: vi.fn(async () => ({
    token: resetToken,
    expiresAt: '2026-08-04T07:30:00.000Z',
    resetUrl: `https://links.example.test/reset-password?token=${resetToken}`,
  })),
  resetPassword: vi.fn(async () => undefined),
  verifyAccessRejected: vi.fn(async () => true),
  verifyRefreshRejected: vi.fn(async () => true),
  verifyResetReplayRejected: vi.fn(async () => true),
  verifyOldPasswordRejected: vi.fn(async () => true),
  loginWithNewPassword: vi.fn(async () => newSession),
  deleteSyntheticAccount: vi.fn(async () => undefined),
  verifySessionRejected: vi.fn(async () => true),
  verifyAccountDeleted: vi.fn(async () => true),
  cleanupSyntheticAccount: vi.fn(async () => true),
  close: vi.fn(async () => undefined),
});

const run = (
  adapter: StagingPasswordResetAdapter,
  confirmation = stagingSmokeConfirmation(plan),
  trustedResetRoute = 'https://links.example.test/reset-password',
) => {
  const times = [
    new Date('2026-08-04T07:00:00.000Z'),
    new Date('2026-08-04T07:01:00.000Z'),
  ];
  return runStagingPasswordResetComposition({
    plan,
    confirmation,
    trustedResetRoute,
    adapter,
    now: () => times.shift()!,
  });
};

describe('staging password-reset composition', () => {
  it('verifies reset, revocation, replay rejection, and cleanup', async () => {
    const calls: string[] = [];
    const adapter = createAdapter();
    let capabilityCheck = 0;
    adapter.verifyCapabilitiesDisabled = vi.fn(async () => {
      calls.push(
        capabilityCheck++ === 0
          ? 'capabilities_before'
          : 'capabilities_after',
      );
      return true;
    });
    adapter.verifySendOnlyDeliveryReady = vi.fn(async () => {
      calls.push('delivery_ready');
      return true;
    });
    adapter.verifySyntheticFixtureScope = vi.fn(async () => {
      calls.push('synthetic_scope');
      return true;
    });
    adapter.registerSyntheticAccount = vi.fn(async () => {
      calls.push('register');
      return oldSession;
    });
    adapter.verifySessionActive = vi.fn(async () => {
      calls.push('session_active');
      return true;
    });
    adapter.requestResetAndCaptureDelivery = vi.fn(async () => {
      calls.push('request_reset');
      return {
        token: resetToken,
        expiresAt: '2026-08-04T07:30:00.000Z',
        resetUrl: `https://links.example.test/reset-password?token=${resetToken}`,
      };
    });
    adapter.resetPassword = vi.fn(async () => {
      calls.push('reset_password');
    });
    adapter.verifyAccessRejected = vi.fn(async () => {
      calls.push('old_access_rejected');
      return true;
    });
    adapter.verifyRefreshRejected = vi.fn(async () => {
      calls.push('old_refresh_rejected');
      return true;
    });
    adapter.verifyResetReplayRejected = vi.fn(async () => {
      calls.push('reset_replay_rejected');
      return true;
    });
    adapter.verifyOldPasswordRejected = vi.fn(async () => {
      calls.push('old_password_rejected');
      return true;
    });
    adapter.loginWithNewPassword = vi.fn(async () => {
      calls.push('new_login');
      return newSession;
    });
    adapter.deleteSyntheticAccount = vi.fn(async () => {
      calls.push('delete_account');
    });
    adapter.verifySessionRejected = vi.fn(async () => {
      calls.push('new_session_rejected');
      return true;
    });
    adapter.verifyAccountDeleted = vi.fn(async () => {
      calls.push('account_deleted');
      return true;
    });
    adapter.close = vi.fn(async () => {
      calls.push('close');
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'passed',
      capabilitiesRemainedDisabled: true,
      sendOnlyDeliveryReady: true,
      syntheticFixtureVerified: true,
      deliveryCaptured: true,
      trustedResetLinkVerified: true,
      passwordResetVerified: true,
      oldSessionRevoked: true,
      resetReplayRejected: true,
      oldPasswordRejected: true,
      newPasswordLoginVerified: true,
      accountDeleted: true,
      cleanupVerified: true,
      runtimeClosed: true,
    });
    expect(calls).toEqual([
      'capabilities_before',
      'delivery_ready',
      'synthetic_scope',
      'register',
      'session_active',
      'request_reset',
      'reset_password',
      'old_access_rejected',
      'old_refresh_rejected',
      'reset_replay_rejected',
      'old_password_rejected',
      'new_login',
      'delete_account',
      'new_session_rejected',
      'account_deleted',
      'capabilities_after',
      'close',
    ]);
    expect(adapter.cleanupSyntheticAccount).not.toHaveBeenCalled();
    expect(JSON.stringify(evidence)).not.toContain(resetToken);
    expect(JSON.stringify(evidence)).not.toContain('links.example.test');
  });

  it('rejects invalid confirmation before runtime inspection', async () => {
    const adapter = createAdapter();

    await expect(
      run(adapter, 'STAGING:wrong:confirmation'),
    ).rejects.toBeInstanceOf(StagingPasswordResetCompositionError);
    expect(adapter.verifyCapabilitiesDisabled).not.toHaveBeenCalled();
    expect(adapter.close).not.toHaveBeenCalled();
  });

  it('rejects an untrusted captured reset link and cleans the account', async () => {
    const adapter = createAdapter();
    adapter.requestResetAndCaptureDelivery = vi.fn(async () => ({
      token: resetToken,
      expiresAt: '2026-08-04T07:30:00.000Z',
      resetUrl: `https://evil.example.test/reset-password?token=${resetToken}`,
    }));

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'request_reset',
      deliveryCaptured: false,
      trustedResetLinkVerified: false,
      cleanupVerified: true,
      capabilitiesRemainedDisabled: true,
      runtimeClosed: true,
    });
    expect(adapter.resetPassword).not.toHaveBeenCalled();
    expect(adapter.cleanupSyntheticAccount).toHaveBeenCalledTimes(1);
    expect(adapter.verifyCapabilitiesDisabled).toHaveBeenCalledTimes(2);
    expect(adapter.close).toHaveBeenCalledTimes(1);
  });

  it('fails when either old access or refresh session remains valid', async () => {
    const adapter = createAdapter();
    adapter.verifyRefreshRejected = vi.fn(async () => false);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'verify_old_session_rejected',
      passwordResetVerified: true,
      oldSessionRevoked: false,
      cleanupVerified: true,
      runtimeClosed: true,
    });
    expect(adapter.verifyResetReplayRejected).not.toHaveBeenCalled();
    expect(adapter.loginWithNewPassword).not.toHaveBeenCalled();
  });

  it('redacts a reset failure and still executes cleanup and close', async () => {
    const adapter = createAdapter();
    adapter.resetPassword = vi.fn(async () => {
      throw new Error(`provider-secret:${resetToken}`);
    });

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'reset_password',
      passwordResetVerified: false,
      cleanupVerified: true,
      runtimeClosed: true,
    });
    expect(adapter.cleanupSyntheticAccount).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(evidence)).not.toContain('provider-secret');
    expect(JSON.stringify(evidence)).not.toContain(resetToken);
  });

  it('fails closed when capabilities change after successful cleanup', async () => {
    const adapter = createAdapter();
    adapter.verifyCapabilitiesDisabled = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    await expect(run(adapter)).resolves.toMatchObject({
      outcome: 'failed',
      failureStage: 'capabilities_after',
      accountDeleted: true,
      cleanupVerified: true,
      capabilitiesRemainedDisabled: false,
      runtimeClosed: true,
    });
  });

  it('reports cleanup failure without replacing the original failure stage', async () => {
    const adapter = createAdapter();
    adapter.verifySessionActive = vi.fn(async () => false);
    adapter.cleanupSyntheticAccount = vi.fn(async () => false);

    const evidence = await run(adapter);

    expect(evidence).toMatchObject({
      outcome: 'failed',
      failureStage: 'verify_session_active',
      cleanupVerified: false,
      runtimeClosed: true,
    });
    expect(
      evidence.steps.find((step) => step.id === 'cleanup'),
    ).toMatchObject({ outcome: 'failed' });
  });
});
