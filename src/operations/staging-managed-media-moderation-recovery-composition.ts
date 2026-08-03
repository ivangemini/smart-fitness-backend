import { z } from 'zod';

import type {
  StagingSyntheticAuthLeaseProvider,
  StagingSyntheticAuthLeaseResult,
} from './staging-auth-session-lease.js';
import {
  runStagingManagedMediaModerationRecovery,
  type StagingManagedMediaExpiredProcessingLease,
  type StagingManagedMediaModerationRecoveryEvidence,
} from './staging-managed-media-moderation-recovery.js';
import {
  createStagingManagedMediaModerationRuntimeResources,
  type StagingManagedMediaModerationRuntimeResources,
} from './staging-managed-media-moderation-runtime-binding.js';
import {
  createStagingManagedMediaQuarantineLeaseProvider,
  type StagingManagedMediaQuarantineLeaseProvider,
  type StagingManagedMediaQuarantineLeaseResult,
} from './staging-managed-media-quarantine-lease.js';
import type { StagingManagedMediaFixture } from './staging-managed-media-smoke-contracts.js';
import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

const MAX_RECOVERY_LEASE_WAIT_MS = 15 * 60 * 1000 + 1_000;

export const STAGING_MANAGED_MEDIA_MODERATION_RECOVERY_COMPOSITION_EVIDENCE_VERSION =
  'smart-fitness.staging-managed-media-moderation-recovery-composition-evidence.v1' as const;

export type StagingManagedMediaModerationRecoveryCompositionFailureStage =
  'runtime' | 'auth' | 'media' | 'preparation' | 'recovery' | 'runtime_close';

type RecoveryCallbackResult = {
  preparationOutcome: 'passed' | 'failed';
  leaseExpiryObserved: boolean;
  recovery?: StagingManagedMediaModerationRecoveryEvidence;
};

export type StagingManagedMediaModerationRecoveryCompositionEvidence = {
  schemaVersion: typeof STAGING_MANAGED_MEDIA_MODERATION_RECOVERY_COMPOSITION_EVIDENCE_VERSION;
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_moderation_recovery_composition';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: StagingManagedMediaModerationRecoveryCompositionFailureStage;
  runtime: {
    prepared: boolean;
    privateObjectStorageReady: boolean;
    moderationProvidersReady: boolean;
    publicCapabilitiesDisabled: boolean;
    closed: boolean;
  };
  auth: {
    started: boolean;
    outcome: 'passed' | 'failed' | 'not_run';
    callbackOutcome: 'passed' | 'failed' | 'not_run';
    accountDeleted: boolean;
    sessionRevocationVerified: boolean;
  };
  media: {
    started: boolean;
    outcome: 'passed' | 'failed' | 'not_run';
    callbackOutcome: 'passed' | 'failed' | 'not_run';
    capabilitiesRemainedDisabled: boolean;
    assetDeleted: boolean;
    replayVerified: boolean;
    cleanupAttempted: boolean;
    cleanupSucceeded: boolean;
  };
  preparation: {
    started: boolean;
    outcome: 'passed' | 'failed' | 'not_run';
    processingLeasePrepared: boolean;
    leaseExpiryObserved: boolean;
  };
  recovery: {
    started: boolean;
    outcome: 'passed' | 'failed' | 'not_run';
    capabilitiesRemainedDisabled: boolean;
    recoveryVerified: boolean;
    replayVerified: boolean;
    ownerReadVerified: boolean;
  };
};

export type StagingManagedMediaModerationRecoveryCompositionDependencies = {
  prepareRuntime(
    plan: StagingSmokePlan,
    env: NodeJS.ProcessEnv,
  ): Promise<StagingManagedMediaModerationRuntimeResources>;
  createQuarantineLeaseProvider: typeof createStagingManagedMediaQuarantineLeaseProvider;
  waitForLeaseExpiry(leaseExpiresAt: Date): Promise<void>;
  runRecovery: typeof runStagingManagedMediaModerationRecovery;
};

export class StagingManagedMediaModerationRecoveryCompositionError extends Error {
  constructor() {
    super(
      'Staging managed-media moderation recovery composition input is invalid',
    );
    this.name = 'StagingManagedMediaModerationRecoveryCompositionError';
  }
}

const waitForLeaseExpiry = async (leaseExpiresAt: Date): Promise<void> => {
  const delayMs = Math.max(0, leaseExpiresAt.getTime() - Date.now() + 1);
  if (delayMs > MAX_RECOVERY_LEASE_WAIT_MS) {
    throw new Error(
      'Synthetic moderation lease wait is outside bounded limits',
    );
  }
  if (delayMs === 0) return;
  await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
};

const defaultDependencies: StagingManagedMediaModerationRecoveryCompositionDependencies =
  {
    prepareRuntime: (plan, env) =>
      createStagingManagedMediaModerationRuntimeResources(plan, env),
    createQuarantineLeaseProvider:
      createStagingManagedMediaQuarantineLeaseProvider,
    waitForLeaseExpiry,
    runRecovery: runStagingManagedMediaModerationRecovery,
  };

const emptyAuth =
  (): StagingManagedMediaModerationRecoveryCompositionEvidence['auth'] => ({
    started: false,
    outcome: 'not_run',
    callbackOutcome: 'not_run',
    accountDeleted: false,
    sessionRevocationVerified: false,
  });

const emptyMedia =
  (): StagingManagedMediaModerationRecoveryCompositionEvidence['media'] => ({
    started: false,
    outcome: 'not_run',
    callbackOutcome: 'not_run',
    capabilitiesRemainedDisabled: false,
    assetDeleted: false,
    replayVerified: false,
    cleanupAttempted: false,
    cleanupSucceeded: false,
  });

const emptyPreparation =
  (): StagingManagedMediaModerationRecoveryCompositionEvidence['preparation'] => ({
    started: false,
    outcome: 'not_run',
    processingLeasePrepared: false,
    leaseExpiryObserved: false,
  });

const emptyRecovery =
  (): StagingManagedMediaModerationRecoveryCompositionEvidence['recovery'] => ({
    started: false,
    outcome: 'not_run',
    capabilitiesRemainedDisabled: false,
    recoveryVerified: false,
    replayVerified: false,
    ownerReadVerified: false,
  });

const summarizeMedia = (
  result: StagingManagedMediaQuarantineLeaseResult<RecoveryCallbackResult>,
): StagingManagedMediaModerationRecoveryCompositionEvidence['media'] => ({
  started: true,
  outcome: result.media.outcome,
  callbackOutcome: result.callback.outcome,
  capabilitiesRemainedDisabled: result.media.capabilitiesRemainedDisabled,
  assetDeleted: result.media.assetDeleted,
  replayVerified: result.media.replayVerified,
  cleanupAttempted: result.media.cleanupAttempted,
  cleanupSucceeded: result.media.cleanupSucceeded,
});

const summarizeRecovery = (
  evidence: StagingManagedMediaModerationRecoveryEvidence,
): StagingManagedMediaModerationRecoveryCompositionEvidence['recovery'] => ({
  started: true,
  outcome: evidence.outcome,
  capabilitiesRemainedDisabled: evidence.capabilitiesRemainedDisabled,
  recoveryVerified: evidence.recoveryVerified,
  replayVerified: evidence.replayVerified,
  ownerReadVerified: evidence.ownerReadVerified,
});

const mediaPassed = (
  evidence: StagingManagedMediaModerationRecoveryCompositionEvidence['media'],
): boolean =>
  evidence.started &&
  evidence.outcome === 'passed' &&
  evidence.callbackOutcome === 'passed' &&
  evidence.capabilitiesRemainedDisabled &&
  evidence.assetDeleted &&
  evidence.replayVerified &&
  (!evidence.cleanupAttempted || evidence.cleanupSucceeded);

const recoveryPassed = (
  evidence: StagingManagedMediaModerationRecoveryCompositionEvidence['recovery'],
): boolean =>
  evidence.started &&
  evidence.outcome === 'passed' &&
  evidence.capabilitiesRemainedDisabled &&
  evidence.recoveryVerified &&
  evidence.replayVerified &&
  evidence.ownerReadVerified;

const validLeaseBinding = (
  recoveryLease: StagingManagedMediaExpiredProcessingLease,
  quarantineLease: {
    assetId: string;
    assetType: 'avatar' | 'workout_post_image';
    stateVersion: number;
  },
): boolean =>
  recoveryLease.assetId === quarantineLease.assetId &&
  recoveryLease.assetType === quarantineLease.assetType &&
  recoveryLease.stateVersion > quarantineLease.stateVersion;

export const runStagingManagedMediaModerationRecoveryComposition = async ({
  plan: rawPlan,
  confirmation,
  fixture,
  authLeaseProvider,
  env = process.env,
  dependencies = defaultDependencies,
  now = () => new Date(),
  monotonicNow = () => performance.now(),
}: {
  plan: unknown;
  confirmation: string;
  fixture: StagingManagedMediaFixture;
  authLeaseProvider: StagingSyntheticAuthLeaseProvider;
  env?: NodeJS.ProcessEnv;
  dependencies?: StagingManagedMediaModerationRecoveryCompositionDependencies;
  now?: () => Date;
  monotonicNow?: () => number;
}): Promise<StagingManagedMediaModerationRecoveryCompositionEvidence> => {
  let plan: StagingSmokePlan;
  try {
    plan = parseStagingSmokePlan(rawPlan);
    if (confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
  } catch {
    throw new StagingManagedMediaModerationRecoveryCompositionError();
  }

  const baseEvidence = {
    schemaVersion:
      STAGING_MANAGED_MEDIA_MODERATION_RECOVERY_COMPOSITION_EVIDENCE_VERSION,
    targetEnvironment: 'staging' as const,
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: plan.allowedHostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_moderation_recovery_composition' as const,
    startedAt: now().toISOString(),
  };

  let resources: StagingManagedMediaModerationRuntimeResources | undefined;
  let runtime = {
    prepared: false,
    privateObjectStorageReady: false,
    moderationProvidersReady: false,
    publicCapabilitiesDisabled: false,
    closed: false,
  };
  let auth = emptyAuth();
  let media = emptyMedia();
  let preparation = emptyPreparation();
  let recovery = emptyRecovery();
  let failureStage:
    StagingManagedMediaModerationRecoveryCompositionFailureStage | undefined;

  try {
    resources = await dependencies.prepareRuntime(plan, env);
    runtime = {
      prepared: true,
      privateObjectStorageReady:
        resources.runtime.privateObjectStorageReady === true,
      moderationProvidersReady:
        resources.runtime.moderationProvidersReady === true,
      publicCapabilitiesDisabled:
        resources.runtime.publicCapabilitiesDisabled === true,
      closed: false,
    };
    if (
      !runtime.privateObjectStorageReady ||
      !runtime.moderationProvidersReady ||
      !runtime.publicCapabilitiesDisabled
    ) {
      failureStage = 'runtime';
    }
  } catch {
    failureStage = 'runtime';
  }

  if (!failureStage && resources) {
    try {
      const authResult: StagingSyntheticAuthLeaseResult<
        StagingManagedMediaQuarantineLeaseResult<RecoveryCallbackResult>
      > = await authLeaseProvider.withSyntheticSession(
        { plan, confirmation },
        async (authLease) => {
          const syntheticOwnerId = z
            .string()
            .uuid()
            .parse(authLease.syntheticOwnerId);
          const moderationAdapter =
            resources!.runtime.createAdapter(syntheticOwnerId);
          const quarantineProvider: StagingManagedMediaQuarantineLeaseProvider =
            dependencies.createQuarantineLeaseProvider({
              adapter: resources!.runtime.createUploadAdapter(syntheticOwnerId),
              now,
              monotonicNow,
            });
          return quarantineProvider.withQuarantinedAsset(
            { plan, confirmation, fixture },
            async (lease) => {
              let recoveryLease: StagingManagedMediaExpiredProcessingLease;
              let leaseExpiresAt: Date;
              try {
                const prepared =
                  await moderationAdapter.prepareOwnedRecoveryLease(
                    syntheticOwnerId,
                    lease.assetId,
                  );
                recoveryLease = prepared.lease;
                leaseExpiresAt = prepared.leaseExpiresAt;
                if (
                  !validLeaseBinding(recoveryLease, lease) ||
                  !(leaseExpiresAt instanceof Date) ||
                  !Number.isFinite(leaseExpiresAt.getTime())
                ) {
                  throw new Error('Processing lease binding failed');
                }
                await dependencies.waitForLeaseExpiry(leaseExpiresAt);
              } catch {
                return {
                  preparationOutcome: 'failed',
                  leaseExpiryObserved: false,
                };
              }

              try {
                const recoveryEvidence = await dependencies.runRecovery({
                  plan,
                  confirmation,
                  syntheticOwnerId,
                  lease: recoveryLease,
                  adapter: moderationAdapter,
                  now,
                });
                return {
                  preparationOutcome: 'passed',
                  leaseExpiryObserved: true,
                  recovery: recoveryEvidence,
                };
              } catch {
                return {
                  preparationOutcome: 'passed',
                  leaseExpiryObserved: true,
                };
              }
            },
          );
        },
      );

      auth = {
        started: true,
        outcome: authResult.auth.outcome,
        callbackOutcome: authResult.callback.outcome,
        accountDeleted: authResult.auth.accountDeleted,
        sessionRevocationVerified: authResult.auth.sessionRevocationVerified,
      };
      if (authResult.result) {
        media = summarizeMedia(authResult.result);
        if (authResult.result.result) {
          preparation = {
            started: true,
            outcome: authResult.result.result.preparationOutcome,
            processingLeasePrepared:
              authResult.result.result.preparationOutcome === 'passed',
            leaseExpiryObserved: authResult.result.result.leaseExpiryObserved,
          };
          if (authResult.result.result.recovery) {
            recovery = summarizeRecovery(authResult.result.result.recovery);
          }
        }
      }

      const authPassed =
        auth.outcome === 'passed' &&
        auth.accountDeleted &&
        auth.sessionRevocationVerified;
      if (!authPassed) {
        failureStage = 'auth';
      } else if (!mediaPassed(media)) {
        failureStage = 'media';
      } else if (
        preparation.outcome !== 'passed' ||
        !preparation.processingLeasePrepared ||
        !preparation.leaseExpiryObserved
      ) {
        failureStage = 'preparation';
      } else if (!recoveryPassed(recovery)) {
        failureStage = 'recovery';
      }
    } catch {
      auth = {
        started: true,
        outcome: 'failed',
        callbackOutcome: 'failed',
        accountDeleted: false,
        sessionRevocationVerified: false,
      };
      failureStage = 'auth';
    }
  }

  if (resources) {
    try {
      await resources.close();
      runtime.closed = true;
    } catch {
      runtime.closed = false;
      failureStage = 'runtime_close';
    }
  }

  return {
    ...baseEvidence,
    completedAt: now().toISOString(),
    outcome: failureStage ? 'failed' : 'passed',
    ...(failureStage ? { failureStage } : {}),
    runtime,
    auth,
    media,
    preparation,
    recovery,
  };
};
