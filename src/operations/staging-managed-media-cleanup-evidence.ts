import { z } from 'zod';

import type { SocialMediaAssetRow } from '../schema/social-media-assets.js';

export type StagingManagedMediaCleanupAdapter = {
  getOwnedAsset(
    ownerId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow | null>;
  cleanupDeletedAsset(
    ownerId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow>;
};

export type StagingManagedMediaCleanupEvidence = {
  schemaVersion: 'smart-fitness.staging-managed-media-cleanup-evidence.v1';
  scenario: 'managed_media_exact_owner_cleanup';
  outcome: 'passed';
  deletedStateVerified: true;
  privateOriginCleanupVerified: true;
  deliveryCleanupVerified: true;
  replayVerified: true;
};

export class StagingManagedMediaCleanupEvidenceError extends Error {
  constructor(
    readonly code:
      | 'not_found'
      | 'invalid_state'
      | 'cleanup_incomplete'
      | 'replay_drift',
  ) {
    super('Staging managed-media cleanup evidence failed');
    this.name = 'StagingManagedMediaCleanupEvidenceError';
  }
}

const ownerIdSchema = z.string().uuid();
const assetIdSchema = z.string().uuid();

const hasRequiredCleanup = (row: SocialMediaAssetRow): boolean =>
  row.state === 'deleted' &&
  (!row.normalizedAt || row.originCleanupAt !== null) &&
  (!row.deliveryStartedAt || row.deliveryCleanupAt !== null);

export const runStagingManagedMediaExactOwnerCleanupEvidence = async (input: {
  syntheticOwnerId: string;
  assetId: string;
  adapter: StagingManagedMediaCleanupAdapter;
}): Promise<StagingManagedMediaCleanupEvidence> => {
  const ownerId = ownerIdSchema.parse(input.syntheticOwnerId);
  const assetId = assetIdSchema.parse(input.assetId);
  const before = await input.adapter.getOwnedAsset(ownerId, assetId);

  if (!before) {
    throw new StagingManagedMediaCleanupEvidenceError('not_found');
  }
  if (
    before.userId !== ownerId ||
    before.id !== assetId ||
    before.state !== 'deleted'
  ) {
    throw new StagingManagedMediaCleanupEvidenceError('invalid_state');
  }

  const cleaned = await input.adapter.cleanupDeletedAsset(ownerId, assetId);
  if (!hasRequiredCleanup(cleaned)) {
    throw new StagingManagedMediaCleanupEvidenceError('cleanup_incomplete');
  }

  const replay = await input.adapter.cleanupDeletedAsset(ownerId, assetId);
  if (
    !hasRequiredCleanup(replay) ||
    replay.id !== cleaned.id ||
    replay.userId !== cleaned.userId ||
    replay.stateVersion !== cleaned.stateVersion ||
    replay.originCleanupAt?.getTime() !== cleaned.originCleanupAt?.getTime() ||
    replay.deliveryCleanupAt?.getTime() !==
      cleaned.deliveryCleanupAt?.getTime()
  ) {
    throw new StagingManagedMediaCleanupEvidenceError('replay_drift');
  }

  return {
    schemaVersion: 'smart-fitness.staging-managed-media-cleanup-evidence.v1',
    scenario: 'managed_media_exact_owner_cleanup',
    outcome: 'passed',
    deletedStateVerified: true,
    privateOriginCleanupVerified: true,
    deliveryCleanupVerified: true,
    replayVerified: true,
  };
};
