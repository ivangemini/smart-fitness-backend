import { z } from 'zod';

import type { RepositoryDb } from '../db/repository.js';
import type { ManagedMediaDeliveryProvider } from '../modules/media-delivery/index.js';
import type { PrivateObjectStorageProvider } from '../modules/object-storage/index.js';
import type { SocialMediaImageValidator } from '../modules/social-media/image-validator.js';
import { SocialMediaUploadRepository } from '../repositories/social-media-upload-repository.js';
import {
  createSocialMediaUploadService,
  toSocialMediaOwnerAssetDto,
} from '../services/social-media-upload/index.js';
import type {
  StagingManagedMediaSignedUploadInput,
  StagingManagedMediaSmokeAdapter,
} from './staging-managed-media-smoke-contracts.js';

const ownerIdSchema = z.string().uuid();

export type StagingSignedUploadTransport = (
  input: StagingManagedMediaSignedUploadInput,
) => Promise<void>;

type UploadServicePort = Pick<
  ReturnType<typeof createSocialMediaUploadService>,
  'createPrivateUpload' | 'completePrivateUpload' | 'deleteOwnedAsset'
>;

type UploadRow = NonNullable<
  Awaited<ReturnType<SocialMediaUploadRepository['getOwnedById']>>
>;

type UploadRepositoryPort = {
  getOwnedById(ownerId: string, assetId: string): Promise<UploadRow | null>;
};

export type StagingManagedMediaOperationalDependencies = {
  createUploadService(input: {
    executionEnabled: true;
    db: RepositoryDb;
    storage: PrivateObjectStorageProvider;
    imageValidator: SocialMediaImageValidator;
    delivery?: ManagedMediaDeliveryProvider;
  }): UploadServicePort;
  createUploadRepository(db: RepositoryDb): UploadRepositoryPort;
  toOwnerAssetDto(row: UploadRow): unknown;
};

export type StagingManagedMediaOperationalAdapterOptions = {
  executionMode: 'staging_pre_enablement';
  db: RepositoryDb;
  syntheticOwnerId: string;
  storage: PrivateObjectStorageProvider;
  imageValidator: SocialMediaImageValidator;
  delivery?: ManagedMediaDeliveryProvider;
  verifyCapabilitiesDisabled(): Promise<boolean>;
  signedUploadTransport?: StagingSignedUploadTransport;
};

const defaultDependencies: StagingManagedMediaOperationalDependencies = {
  createUploadService: ({
    executionEnabled,
    db,
    storage,
    imageValidator,
    delivery,
  }): UploadServicePort =>
    createSocialMediaUploadService(
      db,
      storage,
      imageValidator,
      executionEnabled,
      delivery,
    ),
  createUploadRepository: (db): UploadRepositoryPort =>
    new SocialMediaUploadRepository(db),
  toOwnerAssetDto: (row): unknown => toSocialMediaOwnerAssetDto(row),
};

export const createBoundedStagingSignedUploadTransport =
  (fetchImpl: typeof fetch = fetch): StagingSignedUploadTransport =>
  async (input): Promise<void> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), input.timeoutMs);
    try {
      const response = await fetchImpl(input.url, {
        method: input.method,
        headers: input.headers,
        body: input.bytes,
        redirect: 'error',
        signal: controller.signal,
      });
      if (response.status < 200 || response.status >= 300) {
        throw new Error('Signed staging upload failed');
      }
    } finally {
      clearTimeout(timeout);
    }
  };

export const createStagingManagedMediaOperationalAdapter = (
  options: StagingManagedMediaOperationalAdapterOptions,
  dependencies: StagingManagedMediaOperationalDependencies = defaultDependencies,
): StagingManagedMediaSmokeAdapter => {
  if (options.executionMode !== 'staging_pre_enablement') {
    throw new Error('Managed-media operational adapter mode is invalid');
  }
  const syntheticOwnerId = ownerIdSchema.parse(options.syntheticOwnerId);
  const service = dependencies.createUploadService({
    executionEnabled: true,
    db: options.db,
    storage: options.storage,
    imageValidator: options.imageValidator,
    ...(options.delivery ? { delivery: options.delivery } : {}),
  });
  const repository = dependencies.createUploadRepository(options.db);
  const signedUploadTransport =
    options.signedUploadTransport ??
    createBoundedStagingSignedUploadTransport();

  return {
    verifyCapabilitiesDisabled: options.verifyCapabilitiesDisabled,
    createUpload: (input) =>
      service.createPrivateUpload(syntheticOwnerId, input),
    putSignedUpload: (input) => signedUploadTransport(input),
    completeUpload: (assetId, input) =>
      service.completePrivateUpload(syntheticOwnerId, assetId, input),
    getAsset: async (assetId) => {
      const row = await repository.getOwnedById(syntheticOwnerId, assetId);
      if (!row) throw new Error('Synthetic managed-media asset was not found');
      return dependencies.toOwnerAssetDto(row);
    },
    deleteAsset: (assetId, input) =>
      service.deleteOwnedAsset(syntheticOwnerId, assetId, input),
  };
};
