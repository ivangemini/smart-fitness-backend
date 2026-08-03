import { z } from 'zod';

import type { RepositoryDb } from '../db/repository.js';
import { SocialMediaUploadRepository } from '../repositories/social-media-upload-repository.js';
import type {
  SocialMediaDeliveryRecoveryService,
  SocialMediaDeliveryWorker,
} from '../services/social-media-delivery/index.js';
import { toSocialMediaOwnerAssetDto } from '../services/social-media-upload/index.js';
import type { StagingManagedMediaDeliveryProcessingAdapter } from './staging-managed-media-delivery-processing.js';
import type { StagingManagedMediaDeliveryPreparationAdapter } from './staging-managed-media-delivery-recovery-preparation.js';
import type { StagingManagedMediaDeliveryRecoveryAdapter } from './staging-managed-media-delivery-recovery.js';

const ownerIdSchema = z.string().uuid();
const assetIdSchema = z.string().uuid();

type DeliveryWorkerPort = Pick<SocialMediaDeliveryWorker, 'processOwnedAsset'>;
type DeliveryRecoveryPort = Pick<
  SocialMediaDeliveryRecoveryService,
  'recoverExpiredOwnedAsset'
>;
type DeliveryRow = Awaited<ReturnType<DeliveryWorkerPort['processOwnedAsset']>>;

type DeliveryRepositoryPort = {
  getOwnedById(ownerId: string, assetId: string): Promise<DeliveryRow | null>;
};

export type StagingManagedMediaDeliveryOperationalAdapter =
  StagingManagedMediaDeliveryProcessingAdapter &
    StagingManagedMediaDeliveryPreparationAdapter &
    StagingManagedMediaDeliveryRecoveryAdapter;

export type StagingManagedMediaDeliveryOperationalDependencies = {
  createRepository(db: RepositoryDb): DeliveryRepositoryPort;
  toOwnerAssetDto(row: DeliveryRow): unknown;
};

export type StagingManagedMediaDeliveryOperationalAdapterOptions = {
  executionMode: 'staging_pre_enablement';
  db: RepositoryDb;
  syntheticOwnerId: string;
  worker: DeliveryWorkerPort;
  preparation: StagingManagedMediaDeliveryPreparationAdapter;
  recovery: DeliveryRecoveryPort;
  verifyCapabilitiesDisabled(): Promise<boolean>;
};

const defaultDependencies: StagingManagedMediaDeliveryOperationalDependencies =
  {
    createRepository: (db): DeliveryRepositoryPort =>
      new SocialMediaUploadRepository(db),
    toOwnerAssetDto: (row): unknown => toSocialMediaOwnerAssetDto(row),
  };

export const createStagingManagedMediaDeliveryOperationalAdapter = (
  options: StagingManagedMediaDeliveryOperationalAdapterOptions,
  dependencies: StagingManagedMediaDeliveryOperationalDependencies = defaultDependencies,
): StagingManagedMediaDeliveryOperationalAdapter => {
  if (options.executionMode !== 'staging_pre_enablement') {
    throw new Error('Managed-media delivery operational mode is invalid');
  }

  const syntheticOwnerId = ownerIdSchema.parse(options.syntheticOwnerId);
  const repository = dependencies.createRepository(options.db);

  const requireBoundIdentity = (ownerId: string, assetId: string): string => {
    const parsedOwnerId = ownerIdSchema.parse(ownerId);
    const parsedAssetId = assetIdSchema.parse(assetId);
    if (parsedOwnerId !== syntheticOwnerId) {
      throw new Error('Managed-media delivery owner binding failed');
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
        throw new Error('Synthetic managed-media delivery asset was not found');
      }
      return dependencies.toOwnerAssetDto(row);
    },
  };
};
