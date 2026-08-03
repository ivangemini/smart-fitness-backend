import {
  stagingManagedMediaAssetResultSchema,
  type StagingManagedMediaFixture,
  type StagingManagedMediaSmokeAdapter,
  type StagingManagedMediaSmokeEvidence,
} from './staging-managed-media-smoke-contracts.js';
import { runStagingManagedMediaSmokeScenario } from './staging-managed-media-smoke-scenario.js';
import type { StagingSmokePlan } from './staging-smoke-runner.js';

export type StagingManagedMediaQuarantineLease = Readonly<{
  assetId: string;
  assetType: StagingManagedMediaFixture['assetType'];
  stateVersion: number;
}>;

export type StagingManagedMediaQuarantineCallbackSummary = {
  started: boolean;
  outcome: 'passed' | 'failed' | 'not_run';
};

export type StagingManagedMediaQuarantineLeaseResult<T> = {
  media: StagingManagedMediaSmokeEvidence;
  callback: StagingManagedMediaQuarantineCallbackSummary;
  result?: T;
};

export type StagingManagedMediaQuarantineLeaseProvider = {
  withQuarantinedAsset<T>(
    input: {
      plan: StagingSmokePlan;
      confirmation: string;
      fixture: StagingManagedMediaFixture;
    },
    useAsset: (lease: StagingManagedMediaQuarantineLease) => Promise<T>,
  ): Promise<StagingManagedMediaQuarantineLeaseResult<T>>;
};

export type StagingManagedMediaQuarantineLeaseProviderOptions = {
  adapter: StagingManagedMediaSmokeAdapter;
  now?: () => Date;
  monotonicNow?: () => number;
};

export const createStagingManagedMediaQuarantineLeaseProvider = ({
  adapter,
  now,
  monotonicNow,
}: StagingManagedMediaQuarantineLeaseProviderOptions): StagingManagedMediaQuarantineLeaseProvider => ({
  async withQuarantinedAsset<T>(
    input: {
      plan: StagingSmokePlan;
      confirmation: string;
      fixture: StagingManagedMediaFixture;
    },
    useAsset: (lease: StagingManagedMediaQuarantineLease) => Promise<T>,
  ): Promise<StagingManagedMediaQuarantineLeaseResult<T>> {
    let completedLease: StagingManagedMediaQuarantineLease | undefined;
    let validatedLease: StagingManagedMediaQuarantineLease | undefined;
    let callbackStarted = false;
    let callbackSucceeded = false;
    let callbackResult: T | undefined;

    const leaseAdapter: StagingManagedMediaSmokeAdapter = {
      ...adapter,
      completeUpload: async (assetId, versionInput) => {
        const response = await adapter.completeUpload(assetId, versionInput);
        const asset = stagingManagedMediaAssetResultSchema.parse(response);
        if (
          asset.assetId === assetId &&
          asset.state === 'quarantined' &&
          asset.source !== null &&
          asset.publicDescriptor === null
        ) {
          completedLease = Object.freeze({
            assetId: asset.assetId,
            assetType: asset.assetType,
            stateVersion: asset.stateVersion,
          });
        } else {
          completedLease = undefined;
        }
        return response;
      },
      getAsset: async (assetId) => {
        const response = await adapter.getAsset(assetId);
        const asset = stagingManagedMediaAssetResultSchema.parse(response);
        if (
          completedLease &&
          asset.assetId === completedLease.assetId &&
          asset.assetType === completedLease.assetType &&
          asset.state === 'quarantined' &&
          asset.stateVersion === completedLease.stateVersion &&
          asset.source !== null &&
          asset.publicDescriptor === null
        ) {
          validatedLease = completedLease;
        }
        return response;
      },
      deleteAsset: async (assetId, versionInput) => {
        if (
          !callbackStarted &&
          validatedLease &&
          assetId === validatedLease.assetId
        ) {
          callbackStarted = true;
          try {
            callbackResult = await useAsset(validatedLease);
            callbackSucceeded = true;
          } catch {
            callbackSucceeded = false;
          }
        }
        return adapter.deleteAsset(assetId, versionInput);
      },
    };

    const media = await runStagingManagedMediaSmokeScenario({
      plan: input.plan,
      confirmation: input.confirmation,
      fixture: input.fixture,
      adapter: leaseAdapter,
      ...(now === undefined ? {} : { now }),
      ...(monotonicNow === undefined ? {} : { monotonicNow }),
    });

    return {
      media,
      callback: {
        started: callbackStarted,
        outcome: callbackStarted
          ? callbackSucceeded
            ? 'passed'
            : 'failed'
          : 'not_run',
      },
      ...(callbackSucceeded ? { result: callbackResult as T } : {}),
    };
  },
});
