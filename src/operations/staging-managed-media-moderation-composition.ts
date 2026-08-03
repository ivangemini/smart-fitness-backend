import { z } from 'zod';

import type {
  StagingSyntheticAuthLeaseProvider,
  StagingSyntheticAuthLeaseResult,
} from './staging-auth-session-lease.js';
import {
  runStagingManagedMediaModerationProcessing,
  type StagingManagedMediaModerationDecision,
  type StagingManagedMediaModerationProcessingEvidence,
} from './staging-managed-media-moderation-processing.js';
import {
  createStagingManagedMediaModerationRuntimeResources,
  type StagingManagedMediaModerationRuntimeResources,
} from './staging-managed-media-moderation-runtime-binding.js';
import {
  createStagingManagedMediaQuarantineLeaseProvider,
  type StagingManagedMediaQuarantineLeaseProvider,
  type StagingManagedMediaQuarantineLeaseResult,
} from './staging-managed-media-quarantine-lease.js';
import type {
  StagingManagedMediaFixture,
  StagingManagedMediaSmokeEvidence,
} from './staging-managed-media-smoke-contracts.js';
import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

export const STAGING_MANAGED_MEDIA_MODERATION_COMPOSITION_EVIDENCE_VERSION =
  'smart-fitness.staging-managed-media-moderation-composition-evidence.v1' as const;

export type StagingManagedMediaModerationCompositionFailureStage =
  | 'runtime'
  | 'auth'
  | 'media'
  | 'moderation'
  | 'runtime_close';

export type StagingManagedMediaModerationCompositionEvidence = {
  schemaVersion: typeof STAGING_MANAGED_MEDIA_MODERATION_COMPOSITION_EVIDENCE_VERSION;
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_moderation_composition';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: StagingManagedMediaModerationCompositionFailureStage;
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
  moderation: {
    started: boolean;
    outcome: 'passed' | 'failed' | 'not_run';
    capabilitiesRemainedDisabled: boolean;
    processingVerified: boolean;
    replayVerified: boolean;
    ownerReadVerified: boolean;
    decision: StagingManagedMediaModerationDecision;
  };
};

export type StagingManagedMediaModerationCompositionDependencies = {
  prepareRuntime(
    plan: StagingSmokePlan,
    env: NodeJS.ProcessEnv,
  ): Promise<StagingManagedMediaModerationRuntimeResources>;
  createQuarantineLeaseProvider: typeof createStagingManagedMediaQuarantineLeaseProvider;
  runModerationProcessing: typeof runStagingManagedMediaModerationProcessing;
};

export class StagingManagedMediaModerationCompositionError extends Error {
  constructor() {
    super('Staging managed-media moderation composition input is invalid');
    this.name = 'StagingManagedMediaModerationCompositionError';
  }
}

const defaultDependencies: StagingManagedMediaModerationCompositionDependencies =
  {
    prepareRuntime: (plan, env) =>
      createStagingManagedMediaModerationRuntimeResources(plan, env),
    createQuarantineLeaseProvider:
      createStagingManagedMediaQuarantineLeaseProvider,
    runModerationProcessing: runStagingManagedMediaModerationProcessing,
  };

const emptyAuth =
  (): StagingManagedMediaModerationCompositionEvidence['auth'] => ({
    started: false,
    outcome: 'not_run',
    callbackOutcome: 'not_run',
    accountDeleted: false,
    sessionRevocationVerified: false,
  });

const emptyMedia =
  (): StagingManagedMediaModerationCompositionEvidence['media'] => ({
    started: false,
    outcome: 'not_run',
    callbackOutcome: 'not_run',
    capabilitiesRemainedDisabled: false,
    assetDeleted: false,
    replayVerified: false,
    cleanupAttempted: false,
    cleanupSucceeded: false,
  });

const emptyModeration =
  (): StagingManagedMediaModerationCompositionEvidence['moderation'] => ({
    started: false,
    outcome: 'not_run',
    capabilitiesRemainedDisabled: false,
    processingVerified: false,
    replayVerified: false,
    ownerReadVerified: false,
    decision: 'not_observed',
  });

const summarizeMedia = (
  result: StagingManagedMediaQuarantineLeaseResult<StagingManagedMediaModerationProcessingEvidence>,
): StagingManagedMediaModerationCompositionEvidence['media'] => ({
  started: true,
  outcome: result.media.outcome,
  callbackOutcome: result.callback.outcome,
  capabilitiesRemainedDisabled: result.media.capabilitiesRemainedDisabled,
  assetDeleted: result.media.assetDeleted,
  replayVerified: result.media.replayVerified,
  cleanupAttempted: result.media.cleanupAttempted,
  cleanupSucceeded: result.media.cleanupSucceeded,
});

const summarizeModeration = (
  evidence: StagingManagedMediaModerationProcessingEvidence,
): StagingManagedMediaModerationCompositionEvidence['moderation'] => ({
  started: true,
  outcome: evidence.outcome,
  capabilitiesRemainedDisabled: evidence.capabilitiesRemainedDisabled,
  processingVerified: evidence.processingVerified,
  replayVerified: evidence.replayVerified,
  ownerReadVerified: evidence.ownerReadVerified,
  decision: evidence.decision,
});

const mediaPassed = (
  evidence: StagingManagedMediaModerationCompositionEvidence['media'],
): boolean =>
  evidence.started &&
  evidence.outcome === 'passed' &&
  evidence.callbackOutcome === 'passed' &&
  evidence.capabilitiesRemainedDisabled &&
  evidence.assetDeleted &&
  evidence.replayVerified &&
  (!evidence.cleanupAttempted || evidence.cleanupSucceeded);

const moderationPassed = (
  evidence: StagingManagedMediaModerationCompositionEvidence['moderation'],
): boolean =>
  evidence.started &&
  evidence.outcome === 'passed' &&
  evidence.capabilitiesRemainedDisabled &&
  evidence.processingVerified &&
  evidence.replayVerified &&
  evidence.ownerReadVerified &&
  evidence.decision !== 'not_observed';

export const runStagingManagedMediaModerationComposition = async ({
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
  dependencies?: StagingManagedMediaModerationCompositionDependencies;
  now?: () => Date;
  monotonicNow?: () => number;
}): Promise<StagingManagedMediaModerationCompositionEvidence> => {
  let plan: StagingSmokePlan;
  try {
    plan = parseStagingSmokePlan(rawPlan);
    if (confirmation !== stagingSmokeConfirmation(plan)) {
      throw new Error('Confirmation mismatch');
    }
  } catch {
    throw new StagingManagedMediaModerationCompositionError();
  }

  const baseEvidence = {
    schemaVersion:
      STAGING_MANAGED_MEDIA_MODERATION_COMPOSITION_EVIDENCE_VERSION,
    targetEnvironment: 'staging' as const,
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: plan.allowedHostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_moderation_composition' as const,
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
  let moderation = emptyModeration();
  let failureStage:
    | StagingManagedMediaModerationCompositionFailureStage
    | undefined;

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
        StagingManagedMediaQuarantineLeaseResult<StagingManagedMediaModerationProcessingEvidence>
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
              dependencies.runModerationProcessing({
                plan,
                confirmation,
                syntheticOwnerId,
                lease,
                adapter: resources!.runtime.createAdapter(syntheticOwnerId),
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
        media = summarizeMedia(authResult.result);
        if (authResult.result.result) {
          moderation = summarizeModeration(authResult.result.result);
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
      } else if (!moderationPassed(moderation)) {
        failureStage = 'moderation';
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
    moderation,
  };
};
