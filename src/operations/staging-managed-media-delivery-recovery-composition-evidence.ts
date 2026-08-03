import type { StagingManagedMediaDeliveryRecoveryEvidence } from './staging-managed-media-delivery-recovery.js';
import type { StagingManagedMediaModerationProcessingEvidence } from './staging-managed-media-moderation-processing.js';
import type { StagingManagedMediaQuarantineLeaseResult } from './staging-managed-media-quarantine-lease.js';

export const STAGING_MANAGED_MEDIA_DELIVERY_RECOVERY_COMPOSITION_EVIDENCE_VERSION =
  'smart-fitness.staging-managed-media-delivery-recovery-composition-evidence.v1' as const;

export type StagingManagedMediaDeliveryRecoveryCompositionFailureStage =
  | 'runtime'
  | 'auth'
  | 'media'
  | 'moderation'
  | 'preparation'
  | 'recovery'
  | 'runtime_close';

export type StagingManagedMediaDeliveryRecoveryCallbackResult = {
  moderation?: StagingManagedMediaModerationProcessingEvidence;
  preparationOutcome: 'passed' | 'failed' | 'not_run';
  leaseExpiryObserved: boolean;
  recovery?: StagingManagedMediaDeliveryRecoveryEvidence;
};

export type StagingManagedMediaDeliveryRecoveryCompositionEvidence = {
  schemaVersion: typeof STAGING_MANAGED_MEDIA_DELIVERY_RECOVERY_COMPOSITION_EVIDENCE_VERSION;
  targetEnvironment: 'staging';
  changeId: string;
  exactBackendSha: string;
  apiHostname: string;
  syntheticFixtureNamespace: string;
  scenario: 'managed_media_delivery_recovery_composition';
  startedAt: string;
  completedAt: string;
  outcome: 'passed' | 'failed';
  failureStage?: StagingManagedMediaDeliveryRecoveryCompositionFailureStage;
  runtime: {
    prepared: boolean;
    privateObjectStorageReady: boolean;
    moderationProvidersReady: boolean;
    immutableDeliveryReady: boolean;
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
    decision: 'allow' | 'review_required' | 'reject' | 'not_observed';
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
    immutablePrefixCleanupVerified: boolean;
    recoveryVerified: boolean;
    replayVerified: boolean;
    ownerReadVerified: boolean;
  };
};

type EmptyDeliveryRecoveryCompositionEvidence = Pick<
  StagingManagedMediaDeliveryRecoveryCompositionEvidence,
  'auth' | 'media' | 'moderation' | 'preparation' | 'recovery'
>;

export const emptyDeliveryRecoveryCompositionEvidence =
  (): EmptyDeliveryRecoveryCompositionEvidence => ({
    auth: {
      started: false,
      outcome: 'not_run',
      callbackOutcome: 'not_run',
      accountDeleted: false,
      sessionRevocationVerified: false,
    },
    media: {
      started: false,
      outcome: 'not_run',
      callbackOutcome: 'not_run',
      capabilitiesRemainedDisabled: false,
      assetDeleted: false,
      replayVerified: false,
      cleanupAttempted: false,
      cleanupSucceeded: false,
    },
    moderation: {
      started: false,
      outcome: 'not_run',
      capabilitiesRemainedDisabled: false,
      processingVerified: false,
      replayVerified: false,
      ownerReadVerified: false,
      decision: 'not_observed',
    },
    preparation: {
      started: false,
      outcome: 'not_run',
      processingLeasePrepared: false,
      leaseExpiryObserved: false,
    },
    recovery: {
      started: false,
      outcome: 'not_run',
      capabilitiesRemainedDisabled: false,
      immutablePrefixCleanupVerified: false,
      recoveryVerified: false,
      replayVerified: false,
      ownerReadVerified: false,
    },
  });

export const summarizeDeliveryRecoveryMedia = (
  result: StagingManagedMediaQuarantineLeaseResult<StagingManagedMediaDeliveryRecoveryCallbackResult>,
): StagingManagedMediaDeliveryRecoveryCompositionEvidence['media'] => ({
  started: true,
  outcome: result.media.outcome,
  callbackOutcome: result.callback.outcome,
  capabilitiesRemainedDisabled: result.media.capabilitiesRemainedDisabled,
  assetDeleted: result.media.assetDeleted,
  replayVerified: result.media.replayVerified,
  cleanupAttempted: result.media.cleanupAttempted,
  cleanupSucceeded: result.media.cleanupSucceeded,
});

export const summarizeDeliveryRecoveryModeration = (
  evidence: StagingManagedMediaModerationProcessingEvidence,
): StagingManagedMediaDeliveryRecoveryCompositionEvidence['moderation'] => ({
  started: true,
  outcome: evidence.outcome,
  capabilitiesRemainedDisabled: evidence.capabilitiesRemainedDisabled,
  processingVerified: evidence.processingVerified,
  replayVerified: evidence.replayVerified,
  ownerReadVerified: evidence.ownerReadVerified,
  decision: evidence.decision,
});

export const summarizeDeliveryRecovery = (
  evidence: StagingManagedMediaDeliveryRecoveryEvidence,
): StagingManagedMediaDeliveryRecoveryCompositionEvidence['recovery'] => ({
  started: true,
  outcome: evidence.outcome,
  capabilitiesRemainedDisabled: evidence.capabilitiesRemainedDisabled,
  immutablePrefixCleanupVerified: evidence.immutablePrefixCleanupVerified,
  recoveryVerified: evidence.recoveryVerified,
  replayVerified: evidence.replayVerified,
  ownerReadVerified: evidence.ownerReadVerified,
});

export const deliveryRecoveryMediaPassed = (
  evidence: StagingManagedMediaDeliveryRecoveryCompositionEvidence['media'],
): boolean =>
  evidence.started &&
  evidence.outcome === 'passed' &&
  evidence.callbackOutcome === 'passed' &&
  evidence.capabilitiesRemainedDisabled &&
  evidence.assetDeleted &&
  evidence.replayVerified &&
  (!evidence.cleanupAttempted || evidence.cleanupSucceeded);

export const deliveryRecoveryModerationPassed = (
  evidence: StagingManagedMediaDeliveryRecoveryCompositionEvidence['moderation'],
): boolean =>
  evidence.started &&
  evidence.outcome === 'passed' &&
  evidence.capabilitiesRemainedDisabled &&
  evidence.processingVerified &&
  evidence.replayVerified &&
  evidence.ownerReadVerified &&
  evidence.decision === 'allow';

export const deliveryRecoveryPassed = (
  evidence: StagingManagedMediaDeliveryRecoveryCompositionEvidence['recovery'],
): boolean =>
  evidence.started &&
  evidence.outcome === 'passed' &&
  evidence.capabilitiesRemainedDisabled &&
  evidence.immutablePrefixCleanupVerified &&
  evidence.recoveryVerified &&
  evidence.replayVerified &&
  evidence.ownerReadVerified;
