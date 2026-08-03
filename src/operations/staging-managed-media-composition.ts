import { z } from 'zod';

import type {
  StagingManagedMediaSmokeAdapter,
  StagingManagedMediaSmokeEvidence,
} from './staging-managed-media-smoke-contracts.js';
import { runStagingManagedMediaSmokeScenario } from './staging-managed-media-smoke-scenario.js';
import {
  parseStagingSmokePlan,
  stagingSmokeConfirmation,
  type StagingSmokePlan,
} from './staging-smoke-runner.js';

const syntheticOwnerIdSchema = z.string().uuid();

export type StagingManagedMediaAuthSummary = {
  outcome: 'passed' | 'failed';
  accountDeleted: boolean;
  sessionRevocationVerified: boolean;
};

export type StagingManagedMediaAuthLease = {
  syntheticOwnerId: string;
};

export type StagingManagedMediaAuthLeaseResult<T> = {
  auth: StagingManagedMediaAuthSummary;
  result?: T;
};

export type StagingManagedMediaAuthLeaseProvider = {
  withSyntheticSession<T>(
    input: {
      plan: StagingSmokePlan;
      confirmation: string;
    },
    useSession: (lease: StagingManagedMediaAuthLease) => Promise<T>,
  ): Promise<StagingManagedMediaAuthLeaseResult<T>>;
};

export type StagingManagedMediaRuntime = {
  privateObjectStorageReady: boolean;
  publicCapabilitiesDisabled: boolean;
  createAdapter(syntheticOwnerId: string): StagingManagedMediaSmokeAdapter;
};

export type StagingManagedMediaCompositionDependencies = {
  prepareRuntime(plan: StagingSmokePlan): Promise<StagingManagedMediaRuntime>;
  authLeaseProvider: StagingManagedMediaAuthLeaseProvider;
  runMediaScenario?: typeof runStagingManagedMediaSmokeScenario;
};

export type StagingManagedMediaCompositionEvidence = {
  schemaVersion: 'smart-fitness.staging-managed-media-composition-evidence.v1';
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_staging_composition';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: 'runtime' | 'auth' | 'media';
  runtime: {
    prepared: boolean;
    privateObjectStorageReady: boolean;
    publicCapabilitiesDisabled: boolean;
  };
  auth: {
    started: boolean;
    outcome: 'passed' | 'failed' | 'not_run';
    accountDeleted: boolean;
    sessionRevocationVerified: boolean;
  };
  media: {
    started: boolean;
    outcome: 'passed' | 'failed' | 'not_run';
    capabilitiesRemainedDisabled: boolean;
    assetDeleted: boolean;
    replayVerified: boolean;
    cleanupAttempted: boolean;
    cleanupSucceeded: boolean;
  };
};

const emptyAuthEvidence =
  (): StagingManagedMediaCompositionEvidence['auth'] => ({
    started: false,
    outcome: 'not_run',
    accountDeleted: false,
    sessionRevocationVerified: false,
  });

const emptyMediaEvidence =
  (): StagingManagedMediaCompositionEvidence['media'] => ({
    started: false,
    outcome: 'not_run',
    capabilitiesRemainedDisabled: false,
    assetDeleted: false,
    replayVerified: false,
    cleanupAttempted: false,
    cleanupSucceeded: false,
  });

const summarizeMedia = (
  evidence: StagingManagedMediaSmokeEvidence,
): StagingManagedMediaCompositionEvidence['media'] => ({
  started: true,
  outcome: evidence.outcome,
  capabilitiesRemainedDisabled: evidence.capabilitiesRemainedDisabled,
  assetDeleted: evidence.assetDeleted,
  replayVerified: evidence.replayVerified,
  cleanupAttempted: evidence.cleanupAttempted,
  cleanupSucceeded: evidence.cleanupSucceeded,
});

const summarizeAuth = (
  auth: StagingManagedMediaAuthSummary,
): StagingManagedMediaCompositionEvidence['auth'] => ({
  started: true,
  outcome: auth.outcome,
  accountDeleted: auth.accountDeleted,
  sessionRevocationVerified: auth.sessionRevocationVerified,
});

export const runStagingManagedMediaComposition = async ({
  plan: planInput,
  confirmation,
  fixture,
  dependencies,
  now = () => new Date(),
  monotonicNow = () => performance.now(),
}: {
  plan: unknown;
  confirmation: string;
  fixture: unknown;
  dependencies: StagingManagedMediaCompositionDependencies;
  now?: () => Date;
  monotonicNow?: () => number;
}): Promise<StagingManagedMediaCompositionEvidence> => {
  const plan = parseStagingSmokePlan(planInput);
  if (confirmation !== stagingSmokeConfirmation(plan)) {
    throw new Error('Managed-media composition confirmation is invalid');
  }

  const baseEvidence = {
    schemaVersion:
      'smart-fitness.staging-managed-media-composition-evidence.v1' as const,
    targetEnvironment: 'staging' as const,
    changeId: plan.changeId,
    exactBackendSha: plan.exactBackendSha,
    apiHostname: new URL(plan.apiBaseUrl).hostname,
    syntheticFixtureNamespace: plan.syntheticFixtureNamespace,
    scenario: 'managed_media_staging_composition' as const,
    startedAt: now().toISOString(),
  };

  let runtime: StagingManagedMediaRuntime;
  try {
    runtime = await dependencies.prepareRuntime(plan);
  } catch {
    return {
      ...baseEvidence,
      completedAt: now().toISOString(),
      outcome: 'failed',
      failureStage: 'runtime',
      runtime: {
        prepared: false,
        privateObjectStorageReady: false,
        publicCapabilitiesDisabled: false,
      },
      auth: emptyAuthEvidence(),
      media: emptyMediaEvidence(),
    };
  }

  const runtimeEvidence = {
    prepared: true,
    privateObjectStorageReady: runtime.privateObjectStorageReady,
    publicCapabilitiesDisabled: runtime.publicCapabilitiesDisabled,
  };
  if (
    !runtime.privateObjectStorageReady ||
    !runtime.publicCapabilitiesDisabled
  ) {
    return {
      ...baseEvidence,
      completedAt: now().toISOString(),
      outcome: 'failed',
      failureStage: 'runtime',
      runtime: runtimeEvidence,
      auth: emptyAuthEvidence(),
      media: emptyMediaEvidence(),
    };
  }

  let leaseResult: StagingManagedMediaAuthLeaseResult<StagingManagedMediaSmokeEvidence>;
  try {
    leaseResult = await dependencies.authLeaseProvider.withSyntheticSession(
      { plan, confirmation },
      async (lease) => {
        const syntheticOwnerId = syntheticOwnerIdSchema.parse(
          lease.syntheticOwnerId,
        );
        const adapter = runtime.createAdapter(syntheticOwnerId);
        const runMediaScenario =
          dependencies.runMediaScenario ?? runStagingManagedMediaSmokeScenario;
        return runMediaScenario({
          plan,
          confirmation,
          fixture,
          adapter,
          now,
          monotonicNow,
        });
      },
    );
  } catch {
    return {
      ...baseEvidence,
      completedAt: now().toISOString(),
      outcome: 'failed',
      failureStage: 'auth',
      runtime: runtimeEvidence,
      auth: {
        started: true,
        outcome: 'failed',
        accountDeleted: false,
        sessionRevocationVerified: false,
      },
      media: emptyMediaEvidence(),
    };
  }

  const authEvidence = summarizeAuth(leaseResult.auth);
  const mediaEvidence = leaseResult.result
    ? summarizeMedia(leaseResult.result)
    : emptyMediaEvidence();
  const authPassed =
    authEvidence.outcome === 'passed' &&
    authEvidence.accountDeleted &&
    authEvidence.sessionRevocationVerified;
  const mediaPassed = mediaEvidence.outcome === 'passed';

  return {
    ...baseEvidence,
    completedAt: now().toISOString(),
    outcome: authPassed && mediaPassed ? 'passed' : 'failed',
    ...(!authPassed
      ? { failureStage: 'auth' as const }
      : !mediaPassed
        ? { failureStage: 'media' as const }
        : {}),
    runtime: runtimeEvidence,
    auth: authEvidence,
    media: mediaEvidence,
  };
};
