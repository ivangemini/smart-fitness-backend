import { z } from 'zod';

import type { RepositoryDb } from '../db/repository.js';
import { SocialMediaUploadRepository } from '../repositories/social-media-upload-repository.js';
import type {
  SocialMediaModerationRecoveryService,
  SocialMediaModerationWorker,
} from '../services/social-media-moderation/index.js';
import { toSocialMediaOwnerAssetDto } from '../services/social-media-upload/index.js';
import type { StagingManagedMediaModerationProcessingAdapter } from './staging-managed-media-moderation-processing.js';
import type { StagingManagedMediaModerationRecoveryAdapter } from './staging-managed-media-moderation-recovery.js';
import type { StagingManagedMediaModerationPreparationAdapter } from './staging-managed-media-moderation-recovery-preparation.js';

const ownerIdSchema = z.string().uuid();
const assetIdSchema = z.string().uuid();

type ModerationWorkerPort = Pick<
  SocialMediaModerationWorker,
  'processOwnedAsset'
>;
type ModerationRecoveryPort = Pick<
  SocialMediaModerationRecoveryService,
  'recoverExpiredOwnedAsset'
>;

type ModerationRow = Awaited<
  ReturnType<ModerationWorkerPort['processOwnedAsset']>
>;

type ModerationRepositoryPort = {
  getOwnedById(ownerId: string, assetId: string): Promise<ModerationRow | null>;
};

export type StagingManagedMediaModerationOperationalAdapter =
  StagingManagedMediaModerationProcessingAdapter &
    StagingManagedMediaModerationRecoveryAdapter &
    StagingManagedMediaModerationPreparationAdapter;

export type StagingManagedMediaModerationOperationalDependencies = {
  createRepository(db: RepositoryDb): ModerationRepositoryPort;
  toOwnerAssetDto(row: ModerationRow): unknown;
};

export type StagingManagedMediaModerationOperationalAdapterOptions = {
  executionMode: 'staging_pre_enablement';
  db: RepositoryDb;
  syntheticOwnerId: string;
  worker: ModerationWorkerPort;
  recovery: ModerationRecoveryPort;
  preparation: StagingManagedMediaModerationPreparationAdapter;
  verifyCapabilitiesDisabled(): Promise<boolean>;
};

const defaultDependencies: StagingManagedMediaModerationOperationalDependencies =
  {
    createRepository: (db): ModerationRepositoryPort =>
      new SocialMediaUploadRepository(db),
    toOwnerAssetDto: (row): unknown => toSocialMediaOwnerAssetDto(row),
  };

export const createStagingManagedMediaModerationOperationalAdapter = (
  options: StagingManagedMediaModerationOperationalAdapterOptions,
  dependencies: StagingManagedMediaModerationOperationalDependencies = defaultDependencies,
): StagingManagedMediaModerationOperationalAdapter => {
  if (options.executionMode !== 'staging_pre_enablement') {
    throw new Error('Managed-media moderation operational mode is invalid');
  }

  const syntheticOwnerId = ownerIdSchema.parse(options.syntheticOwnerId);
  const repository = dependencies.createRepository(options.db);

  const requireBoundIdentity = (ownerId: string, assetId: string): string => {
    const parsedOwnerId = ownerIdSchema.parse(ownerId);
    const parsedAssetId = assetIdSchema.parse(assetId);
    if (parsedOwnerId !== syntheticOwnerId) {
      throw new Error('Managed-media moderation owner binding failed');
    }
    return parsedAssetId;
  };

  return {
    verifyCapabilitiesDisabled: options.verifyCapabilitiesDisabled,
    processOwnedAsset: async (ownerId, assetId) => {
      const parsedAssetId = requireBoundIdentity(ownerId, assetId);
      const row = await options.worker.processOwnedAsset(
        syntheticOwnerId,
        parsedAssetId,
      );
      return dependencies.toOwnerAssetDto(row);
    },
    prepareOwnedRecoveryLease: async (ownerId, assetId) => {
      const parsedAssetId = requireBoundIdentity(ownerId, assetId);
      return options.preparation.prepareOwnedRecoveryLease(
        syntheticOwnerId,
        parsedAssetId,
      );
    },
    recoverExpiredOwnedAsset: async (ownerId, assetId) => {
      const parsedAssetId = requireBoundIdentity(ownerId, assetId);
      const row = await options.recovery.recoverExpiredOwnedAsset(
        syntheticOwnerId,
        parsedAssetId,
      );
      return dependencies.toOwnerAssetDto(row);
    },
    getOwnedAsset: async (ownerId, assetId) => {
      const parsedAssetId = requireBoundIdentity(ownerId, assetId);
      const row = await repository.getOwnedById(
        syntheticOwnerId,
        parsedAssetId,
      );
      if (!row) {
        throw new Error('Synthetic managed-media asset was not found');
      }
      return dependencies.toOwnerAssetDto(row);
    },
  };
};
