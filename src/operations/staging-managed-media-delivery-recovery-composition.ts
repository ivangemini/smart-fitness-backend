import { z } from 'zod';

import type {
  StagingSyntheticAuthLeaseProvider,
  StagingSyntheticAuthLeaseResult,
} from './staging-auth-session-lease.js';
import {
  deliveryRecoveryMediaPassed,
  deliveryRecoveryModerationPassed,
  deliveryRecoveryPassed,
  emptyDeliveryRecoveryCompositionEvidence,
  STAGING_MANAGED_MEDIA_DELIVERY_RECOVERY_COMPOSITION_EVIDENCE_VERSION,
  summarizeDeliveryRecovery,
  summarizeDeliveryRecoveryMedia,
  summarizeDeliveryRecoveryModeration,
  type StagingManagedMediaDeliveryRecoveryCallbackResult,
  type StagingManagedMediaDeliveryRecoveryCompositionEvidence,
  type StagingManagedMediaDeliveryRecoveryCompositionFailureStage,
} from './staging-managed-media-delivery-recovery-composition-evidence.js';
import {
  createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources,
  type StagingManagedMediaDeliveryRecoveryCompositionRuntimeResources,
} from './staging-managed-media-delivery-recovery-composition-runtime.js';
import {
  runStagingManagedMediaDeliveryRecovery,
  type StagingManagedMediaExpiredDeliveryLease,
} from './staging-managed-media-delivery-recovery.js';
import {
  runStagingManagedMediaModerationProcessing,
  type StagingManagedMediaModerationProcessingEvidence,
} from './staging-managed-media-moderation-processing.js';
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

export type StagingManagedMediaDeliveryRecoveryCompositionDependencies = {
  prepareRuntime(
    plan: StagingSmokePlan,
    env: NodeJS.ProcessEnv,
  ): Promise<StagingManagedMediaDeliveryRecoveryCompositionRuntimeResources>;
  createQuarantineLeaseProvider: typeof createStagingManagedMediaQuarantineLeaseProvider;
  runModerationProcessing: typeof runStagingManagedMediaModerationProcessing;
  waitForLeaseExpiry(leaseExpiresAt: Date): Promise<void>;
  runRecovery: typeof runStagingManagedMediaDeliveryRecovery;
};

export class StagingManagedMediaDeliveryRecoveryCompositionError extends Error {
  constructor() {
    super(
      'Staging managed-media delivery recovery composition input is invalid',
    );
    this.name = 'StagingManagedMediaDeliveryRecoveryCompositionError';
  }
}

const waitForLeaseExpiry = async (leaseExpiresAt: Date): Promise<void> => {
  const delayMs = Math.max(0, leaseExpiresAt.getTime() - Date.now() + 1);
  if (!Number.isFinite(delayMs) || delayMs > MAX_RECOVERY_LEASE_WAIT_MS) {
    throw new Error('Synthetic delivery lease wait is outside bounded limits');
  }
  if (delayMs === 0) return;
  await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
};

const defaultDependencies: StagingManagedMediaDeliveryRecoveryCompositionDependencies =
  {
    prepareRuntime: (plan, env) =>
      createStagingManagedMediaDeliveryRecoveryCompositionRuntimeResources(
        plan,
        env,
      ),
    createQuarantineLeaseProvider:
      createStagingManagedMediaQuarantineLeaseProvider,
    runModerationProcessing: runStagingManagedMediaModerationProcessing,
    waitForLeaseExpiry,
    runRecovery: runStagingManagedMediaDeliveryRecovery,
  };

const validLeaseBinding = (
  recoveryLease: StagingManagedMediaExpiredDeliveryLease,
  quarantineLease: {
    assetId: string;
    assetType: 'avatar' | 'workout_post_image';
    stateVersion: number;
  },
): boolean =>
  recoveryLease.assetId === quarantineLease.assetId &&
  recoveryLease.assetType === quarantineLease.assetType &&
  recoveryLease.stateVersion > quarantineLease.stateVersion;

const runRecoveryCallback = async ({
  plan,
  confirmation,
  syntheticOwnerId,
  lease,
  moderationAdapter,
  deliveryAdapter,
  dependencies,
  now,
}: {
  plan: StagingSmokePlan;
  confirmation: string;
  syntheticOwnerId: string;
  lease: {
    assetId: string;
    assetType: 'avatar' | 'workout_post_image';
    stateVersion: number;
  };
  moderationAdapter: Parameters<
    typeof runStagingManagedMediaModerationProcessing
  >[0]['adapter'];
  deliveryAdapter: Parameters<
    typeof runStagingManagedMediaDeliveryRecovery
  >[0]['adapter'] & {
    prepareOwnedRecoveryLease(
      ownerId: string,
      assetId: string,
    ): Promise<{
      lease: StagingManagedMediaExpiredDeliveryLease;
      leaseExpiresAt: Date;
    }>;
  };
  dependencies: StagingManagedMediaDeliveryRecoveryCompositionDependencies;
  now: () => Date;
}): Promise<StagingManagedMediaDeliveryRecoveryCallbackResult> => {
  let moderation: StagingManagedMediaModerationProcessingEvidence;
  try {
    moderation = await dependencies.runModerationProcessing({
      plan,
      confirmation,
      syntheticOwnerId,
      lease,
      adapter: moderationAdapter,
      now,
    });
  } catch {
    return {
      preparationOutcome: 'not_run',
      leaseExpiryObserved: false,
    };
  }

  if (
    !deliveryRecoveryModerationPassed(
      summarizeDeliveryRecoveryModeration(moderation),
    )
  ) {
    return {
      moderation,
      preparationOutcome: 'not_run',
      leaseExpiryObserved: false,
    };
  }

  let recoveryLease: StagingManagedMediaExpiredDeliveryLease;
  let leaseExpiresAt: Date;
  try {
    const prepared = await deliveryAdapter.prepareOwnedRecoveryLease(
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
      throw new Error('Delivery processing lease binding failed');
    }
    await dependencies.waitForLeaseExpiry(leaseExpiresAt);
  } catch {
    return {
      moderation,
      preparationOutcome: 'failed',
      leaseExpiryObserved: false,
    };
  }

  try {
    const recovery = await dependencies.runRecovery({
      plan,
      confirmation,
      syntheticOwnerId,
      lease: recoveryLease,
      adapter: deliveryAdapter,
      now,
    });
    return {
      moderation,
      preparationOutcome: 'passed',
      leaseExpiryObserved: true,
      recovery,
    };
  } catch {
    return {
      moderation,
      preparationOutcome: 'passed',
      leaseExpiryObserved: true,
    };
  }
};

export const runStagingManagedMediaDeliveryRecoveryComposition = async ({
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
  dependencies?: StagingManagedMediaDeliveryRecoveryCompositionDependencies;
  now?: () => Date;
  monotonicNow?: () => number;
}): Promise<StagingManagedMediaDeliveryRecoveryCompositionEvidence> => {
  let plan: StagingSmokePlan;
  try {
    plan = parseStagingSmokePlan(rawPlan);
    if (confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
  } catch {
    throw new StagingManagedMediaDeliveryRecoveryCompositionError();
  }

  const baseEvidence = {
    schemaVersion:
      STAGING_MANAGED_MEDIA_DELIVERY_RECOVERY_COMPOSITION_EVIDENCE_VERSION,
    targetEnvironment: 'staging' as const,
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: plan.allowedHostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_delivery_recovery_composition' as const,
    startedAt: now().toISOString(),
  };
  const empty = emptyDeliveryRecoveryCompositionEvidence();
  let resources:
    StagingManagedMediaDeliveryRecoveryCompositionRuntimeResources | undefined;
  let runtime = {
    prepared: false,
    privateObjectStorageReady: false,
    moderationProvidersReady: false,
    immutableDeliveryReady: false,
    publicCapabilitiesDisabled: false,
    closed: false,
  };
  let auth = empty.auth;
  let media = empty.media;
  let moderation = empty.moderation;
  let preparation = empty.preparation;
  let recovery = empty.recovery;
  let failureStage:
    StagingManagedMediaDeliveryRecoveryCompositionFailureStage | undefined;

  try {
    resources = await dependencies.prepareRuntime(plan, env);
    runtime = {
      prepared: true,
      privateObjectStorageReady:
        resources.runtime.privateObjectStorageReady === true,
      moderationProvidersReady:
        resources.runtime.moderationProvidersReady === true,
      immutableDeliveryReady: resources.runtime.immutableDeliveryReady === true,
      publicCapabilitiesDisabled:
        resources.runtime.publicCapabilitiesDisabled === true,
      closed: false,
    };
    if (
      !runtime.privateObjectStorageReady ||
      !runtime.moderationProvidersReady ||
      !runtime.immutableDeliveryReady ||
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
        StagingManagedMediaQuarantineLeaseResult<StagingManagedMediaDeliveryRecoveryCallbackResult>
      > = await authLeaseProvider.withSyntheticSession(
        { plan, confirmation },
        async (authLease) => {
          const syntheticOwnerId = z
            .string()
            .uuid()
            .parse(authLease.syntheticOwnerId);
          const quarantineProvider: StagingManagedMediaQuarantineLeaseProvider =
            dependencies.createQuarantineLeaseProvider({
              adapter: resources!.runtime.createUploadAdapter(syntheticOwnerId),
              now,
              monotonicNow,
            });
          return quarantineProvider.withQuarantinedAsset(
            { plan, confirmation, fixture },
            (lease) =>
              runRecoveryCallback({
                plan,
                confirmation,
                syntheticOwnerId,
                lease,
                moderationAdapter:
                  resources!.runtime.createModerationAdapter(syntheticOwnerId),
                deliveryAdapter:
                  resources!.runtime.createDeliveryAdapter(syntheticOwnerId),
                dependencies,
                now,
              }),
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
        media = summarizeDeliveryRecoveryMedia(authResult.result);
        const result = authResult.result.result;
        if (result) {
          if (result.moderation) {
            moderation = summarizeDeliveryRecoveryModeration(result.moderation);
          }
          preparation = {
            started: result.preparationOutcome !== 'not_run',
            outcome: result.preparationOutcome,
            processingLeasePrepared: result.preparationOutcome === 'passed',
            leaseExpiryObserved: result.leaseExpiryObserved,
          };
          if (result.recovery) {
            recovery = summarizeDeliveryRecovery(result.recovery);
          }
        }
      }

      const authPassed =
        auth.outcome === 'passed' &&
        auth.callbackOutcome === 'passed' &&
        auth.accountDeleted &&
        auth.sessionRevocationVerified;
      if (!authPassed) failureStage = 'auth';
      else if (!deliveryRecoveryMediaPassed(media)) failureStage = 'media';
      else if (!deliveryRecoveryModerationPassed(moderation)) {
        failureStage = 'moderation';
      } else if (
        preparation.outcome !== 'passed' ||
        !preparation.processingLeasePrepared ||
        !preparation.leaseExpiryObserved
      ) {
        failureStage = 'preparation';
      } else if (!deliveryRecoveryPassed(recovery)) failureStage = 'recovery';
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
    moderation,
    preparation,
    recovery,
  };
};
