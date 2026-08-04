import { z } from 'zod';

import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

export const STAGING_PASSWORD_RESET_EVIDENCE_VERSION =
  'smart-fitness.staging-password-reset-evidence.v1' as const;

export type StagingPasswordResetStepId =
  | 'capabilities_before'
  | 'delivery_ready'
  | 'synthetic_scope'
  | 'register_account'
  | 'verify_session_active'
  | 'request_reset'
  | 'reset_password'
  | 'verify_old_session_rejected'
  | 'verify_reset_replay_rejected'
  | 'verify_old_password_rejected'
  | 'login_new_password'
  | 'delete_account'
  | 'verify_account_deleted'
  | 'cleanup'
  | 'capabilities_after'
  | 'runtime_close';

export type StagingPasswordResetSessionLease = Readonly<{
  accessToken: string;
  refreshToken: string;
}>;

export type StagingPasswordResetDeliveryLease = Readonly<{
  token: string;
  expiresAt: string;
  resetUrl: string;
}>;

export type StagingPasswordResetAdapter = {
  verifyCapabilitiesDisabled(): Promise<boolean>;
  verifySendOnlyDeliveryReady(): Promise<boolean>;
  verifySyntheticFixtureScope(): Promise<boolean>;
  registerSyntheticAccount(): Promise<unknown>;
  verifySessionActive(
    session: StagingPasswordResetSessionLease,
  ): Promise<boolean>;
  requestResetAndCaptureDelivery(): Promise<unknown>;
  resetPassword(token: string): Promise<void>;
  verifyAccessRejected(
    session: StagingPasswordResetSessionLease,
  ): Promise<boolean>;
  verifyRefreshRejected(
    session: StagingPasswordResetSessionLease,
  ): Promise<boolean>;
  verifyResetReplayRejected(token: string): Promise<boolean>;
  verifyOldPasswordRejected(): Promise<boolean>;
  loginWithNewPassword(): Promise<unknown>;
  deleteSyntheticAccount(): Promise<void>;
  verifySessionRejected(
    session: StagingPasswordResetSessionLease,
  ): Promise<boolean>;
  verifyAccountDeleted(): Promise<boolean>;
  cleanupSyntheticAccount(): Promise<boolean>;
  close(): Promise<void>;
};

export type StagingPasswordResetEvidence = {
  schemaVersion: typeof STAGING_PASSWORD_RESET_EVIDENCE_VERSION;
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'password_reset_staging_composition';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: StagingPasswordResetStepId;
  capabilitiesRemainedDisabled: boolean;
  sendOnlyDeliveryReady: boolean;
  syntheticFixtureVerified: boolean;
  deliveryCaptured: boolean;
  trustedResetLinkVerified: boolean;
  passwordResetVerified: boolean;
  oldSessionRevoked: boolean;
  resetReplayRejected: boolean;
  oldPasswordRejected: boolean;
  newPasswordLoginVerified: boolean;
  accountDeleted: boolean;
  cleanupVerified: boolean;
  runtimeClosed: boolean;
  steps: Array<{
    id: StagingPasswordResetStepId;
    outcome: 'passed' | 'failed' | 'not_run';
  }>;
};

export type StagingPasswordResetInput = {
  plan: StagingSmokePlan;
  confirmation: string;
  trustedResetRoute: string;
  adapter: StagingPasswordResetAdapter;
  now?: () => Date;
};

export class StagingPasswordResetCompositionError extends Error {
  constructor() {
    super('Staging password-reset composition input is invalid');
    this.name = 'StagingPasswordResetCompositionError';
  }
}

const sessionLeaseSchema = z
  .object({
    accessToken: z.string().min(32).max(8_192),
    refreshToken: z.string().min(32).max(8_192),
  })
  .strict();

const deliveryLeaseSchema = z
  .object({
    token: z
      .string()
      .min(32)
      .max(512)
      .regex(/^[A-Za-z0-9_-]+$/u),
    expiresAt: z.string().datetime({ offset: true }),
    resetUrl: z.string().url().max(2_048),
  })
  .strict();

const parseTrustedResetRoute = (value: string): URL => {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname === '/'
  ) {
    throw new Error('Trusted password-reset route is invalid');
  }
  return url;
};

const validateDeliveryLease = (
  response: unknown,
  trustedRoute: URL,
  observedAt: Date,
): StagingPasswordResetDeliveryLease => {
  const lease = deliveryLeaseSchema.parse(response);
  const expiresAt = new Date(lease.expiresAt);
  const maxExpiry = new Date(observedAt.getTime() + 2 * 60 * 60 * 1_000);
  const resetUrl = new URL(lease.resetUrl);
  if (
    expiresAt <= observedAt ||
    expiresAt > maxExpiry ||
    resetUrl.protocol !== 'https:' ||
    resetUrl.origin !== trustedRoute.origin ||
    resetUrl.pathname !== trustedRoute.pathname ||
    resetUrl.username ||
    resetUrl.password ||
    resetUrl.hash ||
    resetUrl.searchParams.size !== 1 ||
    resetUrl.searchParams.get('token') !== lease.token
  ) {
    throw new Error('Captured password-reset delivery is invalid');
  }
  return Object.freeze(lease);
};

const createSteps = (): StagingPasswordResetEvidence['steps'] => [
  { id: 'capabilities_before', outcome: 'not_run' },
  { id: 'delivery_ready', outcome: 'not_run' },
  { id: 'synthetic_scope', outcome: 'not_run' },
  { id: 'register_account', outcome: 'not_run' },
  { id: 'verify_session_active', outcome: 'not_run' },
  { id: 'request_reset', outcome: 'not_run' },
  { id: 'reset_password', outcome: 'not_run' },
  { id: 'verify_old_session_rejected', outcome: 'not_run' },
  { id: 'verify_reset_replay_rejected', outcome: 'not_run' },
  { id: 'verify_old_password_rejected', outcome: 'not_run' },
  { id: 'login_new_password', outcome: 'not_run' },
  { id: 'delete_account', outcome: 'not_run' },
  { id: 'verify_account_deleted', outcome: 'not_run' },
  { id: 'cleanup', outcome: 'not_run' },
  { id: 'capabilities_after', outcome: 'not_run' },
  { id: 'runtime_close', outcome: 'not_run' },
];

export const runStagingPasswordResetComposition = async ({
  plan: rawPlan,
  confirmation,
  trustedResetRoute: rawTrustedResetRoute,
  adapter,
  now = () => new Date(),
}: StagingPasswordResetInput): Promise<StagingPasswordResetEvidence> => {
  let plan: StagingSmokePlan;
  let trustedResetRoute: URL;
  try {
    plan = parseStagingSmokePlan(rawPlan);
    trustedResetRoute = parseTrustedResetRoute(rawTrustedResetRoute);
    if (confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
  } catch {
    throw new StagingPasswordResetCompositionError();
  }

  const started = now();
  const steps = createSteps();
  let failureStage: StagingPasswordResetStepId | undefined;
  let capabilitiesBefore = false;
  let capabilitiesAfter = false;
  let sendOnlyDeliveryReady = false;
  let syntheticFixtureVerified = false;
  let deliveryCaptured = false;
  let trustedResetLinkVerified = false;
  let passwordResetVerified = false;
  let oldSessionRevoked = false;
  let resetReplayRejected = false;
  let oldPasswordRejected = false;
  let newPasswordLoginVerified = false;
  let accountRegistered = false;
  let accountDeleted = false;
  let cleanupVerified = false;
  let runtimeClosed = false;
  let oldSession: StagingPasswordResetSessionLease | undefined;
  let newSession: StagingPasswordResetSessionLease | undefined;
  let delivery: StagingPasswordResetDeliveryLease | undefined;

  try {
    capabilitiesBefore = await adapter.verifyCapabilitiesDisabled();
    steps[0]!.outcome = capabilitiesBefore ? 'passed' : 'failed';
    if (!capabilitiesBefore) failureStage = 'capabilities_before';
  } catch {
    steps[0]!.outcome = 'failed';
    failureStage = 'capabilities_before';
  }

  if (!failureStage) {
    try {
      sendOnlyDeliveryReady = await adapter.verifySendOnlyDeliveryReady();
      steps[1]!.outcome = sendOnlyDeliveryReady ? 'passed' : 'failed';
      if (!sendOnlyDeliveryReady) failureStage = 'delivery_ready';
    } catch {
      steps[1]!.outcome = 'failed';
      failureStage = 'delivery_ready';
    }
  }

  if (!failureStage) {
    try {
      syntheticFixtureVerified = await adapter.verifySyntheticFixtureScope();
      steps[2]!.outcome = syntheticFixtureVerified ? 'passed' : 'failed';
      if (!syntheticFixtureVerified) failureStage = 'synthetic_scope';
    } catch {
      steps[2]!.outcome = 'failed';
      failureStage = 'synthetic_scope';
    }
  }

  if (!failureStage) {
    try {
      oldSession = Object.freeze(
        sessionLeaseSchema.parse(await adapter.registerSyntheticAccount()),
      );
      accountRegistered = true;
      steps[3]!.outcome = 'passed';
    } catch {
      steps[3]!.outcome = 'failed';
      failureStage = 'register_account';
    }
  }

  if (!failureStage && oldSession) {
    try {
      const active = await adapter.verifySessionActive(oldSession);
      steps[4]!.outcome = active ? 'passed' : 'failed';
      if (!active) failureStage = 'verify_session_active';
    } catch {
      steps[4]!.outcome = 'failed';
      failureStage = 'verify_session_active';
    }
  }

  if (!failureStage) {
    try {
      delivery = validateDeliveryLease(
        await adapter.requestResetAndCaptureDelivery(),
        trustedResetRoute,
        started,
      );
      deliveryCaptured = true;
      trustedResetLinkVerified = true;
      steps[5]!.outcome = 'passed';
    } catch {
      steps[5]!.outcome = 'failed';
      failureStage = 'request_reset';
    }
  }

  if (!failureStage && delivery) {
    try {
      await adapter.resetPassword(delivery.token);
      passwordResetVerified = true;
      steps[6]!.outcome = 'passed';
    } catch {
      steps[6]!.outcome = 'failed';
      failureStage = 'reset_password';
    }
  }

  if (!failureStage && oldSession) {
    try {
      const accessRejected = await adapter.verifyAccessRejected(oldSession);
      const refreshRejected = await adapter.verifyRefreshRejected(oldSession);
      oldSessionRevoked = accessRejected && refreshRejected;
      steps[7]!.outcome = oldSessionRevoked ? 'passed' : 'failed';
      if (!oldSessionRevoked) failureStage = 'verify_old_session_rejected';
    } catch {
      steps[7]!.outcome = 'failed';
      failureStage = 'verify_old_session_rejected';
    }
  }

  if (!failureStage && delivery) {
    try {
      resetReplayRejected = await adapter.verifyResetReplayRejected(
        delivery.token,
      );
      steps[8]!.outcome = resetReplayRejected ? 'passed' : 'failed';
      if (!resetReplayRejected) failureStage = 'verify_reset_replay_rejected';
    } catch {
      steps[8]!.outcome = 'failed';
      failureStage = 'verify_reset_replay_rejected';
    }
  }

  if (!failureStage) {
    try {
      oldPasswordRejected = await adapter.verifyOldPasswordRejected();
      steps[9]!.outcome = oldPasswordRejected ? 'passed' : 'failed';
      if (!oldPasswordRejected) failureStage = 'verify_old_password_rejected';
    } catch {
      steps[9]!.outcome = 'failed';
      failureStage = 'verify_old_password_rejected';
    }
  }

  if (!failureStage) {
    try {
      newSession = Object.freeze(
        sessionLeaseSchema.parse(await adapter.loginWithNewPassword()),
      );
      newPasswordLoginVerified = true;
      steps[10]!.outcome = 'passed';
    } catch {
      steps[10]!.outcome = 'failed';
      failureStage = 'login_new_password';
    }
  }

  if (!failureStage) {
    try {
      await adapter.deleteSyntheticAccount();
      steps[11]!.outcome = 'passed';
    } catch {
      steps[11]!.outcome = 'failed';
      failureStage = 'delete_account';
    }
  }

  if (!failureStage && newSession) {
    try {
      const sessionRejected = await adapter.verifySessionRejected(newSession);
      const deleted = await adapter.verifyAccountDeleted();
      accountDeleted = sessionRejected && deleted;
      steps[12]!.outcome = accountDeleted ? 'passed' : 'failed';
      if (!accountDeleted) failureStage = 'verify_account_deleted';
    } catch {
      steps[12]!.outcome = 'failed';
      failureStage = 'verify_account_deleted';
    }
  }

  if (accountDeleted) {
    cleanupVerified = true;
    steps[13]!.outcome = 'passed';
  } else if (accountRegistered) {
    try {
      cleanupVerified = await adapter.cleanupSyntheticAccount();
      steps[13]!.outcome = cleanupVerified ? 'passed' : 'failed';
      if (!cleanupVerified && !failureStage) failureStage = 'cleanup';
    } catch {
      steps[13]!.outcome = 'failed';
      if (!failureStage) failureStage = 'cleanup';
    }
  }

  if (capabilitiesBefore) {
    try {
      capabilitiesAfter = await adapter.verifyCapabilitiesDisabled();
      steps[14]!.outcome = capabilitiesAfter ? 'passed' : 'failed';
      if (!capabilitiesAfter && !failureStage) {
        failureStage = 'capabilities_after';
      }
    } catch {
      steps[14]!.outcome = 'failed';
      if (!failureStage) failureStage = 'capabilities_after';
    }
  }

  try {
    await adapter.close();
    runtimeClosed = true;
    steps[15]!.outcome = 'passed';
  } catch {
    steps[15]!.outcome = 'failed';
    if (!failureStage) failureStage = 'runtime_close';
  }

  const passed =
    !failureStage &&
    capabilitiesBefore &&
    capabilitiesAfter &&
    sendOnlyDeliveryReady &&
    syntheticFixtureVerified &&
    deliveryCaptured &&
    trustedResetLinkVerified &&
    passwordResetVerified &&
    oldSessionRevoked &&
    resetReplayRejected &&
    oldPasswordRejected &&
    newPasswordLoginVerified &&
    accountDeleted &&
    cleanupVerified &&
    runtimeClosed;

  return {
    schemaVersion: STAGING_PASSWORD_RESET_EVIDENCE_VERSION,
    targetEnvironment: 'staging',
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: plan.allowedHostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'password_reset_staging_composition',
    startedAt: started.toISOString(),
    completedAt: now().toISOString(),
    outcome: passed ? 'passed' : 'failed',
    ...(failureStage ? { failureStage } : {}),
    capabilitiesRemainedDisabled: capabilitiesBefore && capabilitiesAfter,
    sendOnlyDeliveryReady,
    syntheticFixtureVerified,
    deliveryCaptured,
    trustedResetLinkVerified,
    passwordResetVerified,
    oldSessionRevoked,
    resetReplayRejected,
    oldPasswordRejected,
    newPasswordLoginVerified,
    accountDeleted,
    cleanupVerified,
    runtimeClosed,
    steps,
  };
};
