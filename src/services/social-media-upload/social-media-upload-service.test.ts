import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { DeterministicMemoryObjectStorageProvider } from '../../modules/object-storage/index.js';
import {
  SocialMediaImageValidationError,
  type SocialMediaImageValidator,
} from '../../modules/social-media/image-validator.js';
import type { ValidatedSocialMediaSource } from '../../modules/social-media/upload-contracts.js';
import type {
  CreatePendingMediaUploadRowInput,
  DeleteUploadedAssetRowInput,
  MarkUploadFailedRowInput,
  MarkValidatedQuarantineRowInput,
} from '../../repositories/social-media-upload-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import type { SocialMediaCleanupService } from '../social-media-cleanup/index.js';
import {
  SocialMediaUploadService,
  type SocialMediaUploadStore,
} from './social-media-upload-service.js';

class InMemoryUploadStore implements SocialMediaUploadStore {
  readonly rows = new Map<string, SocialMediaAssetRow>();

  async getOwnedById(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaAssetRow | null> {
    const row = this.rows.get(assetId);
    return row?.userId === userId ? row : null;
  }

  async createPendingUpload(
    input: CreatePendingMediaUploadRowInput,
  ): Promise<SocialMediaAssetRow> {
    const existing = [...this.rows.values()].find(
      (row) =>
        row.userId === input.userId &&
        row.idempotencyKey === input.idempotencyKey,
    );
    if (existing) return existing;
    const row: SocialMediaAssetRow = {
      id: input.assetId,
      userId: input.userId,
      assetType: input.assetType,
      state: 'upload_pending',
      lifecycleVersion: 1,
      stateVersion: 1,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      stateReasonCode: null,
      quarantineObjectKey: input.quarantineObjectKey,
      uploadExpiresAt: input.uploadExpiresAt,
      declaredMediaType: input.declaredMediaType,
      declaredByteSize: input.declaredByteSize,
      uploadAttemptCount: 1,
      validationVersion: null,
      validatedMediaType: null,
      validatedByteSize: null,
      sourceWidth: null,
      sourceHeight: null,
      sourcePixelCount: null,
      sourceSha256: null,
      normalizationVersion: null,
      normalizedMasterObjectKey: null,
      normalizedMediaType: null,
      normalizedByteSize: null,
      normalizedWidth: null,
      normalizedHeight: null,
      normalizedPixelCount: null,
      normalizedSha256: null,
      mediaModerationSchemaVersion: null,
      mediaModerationPolicyVersion: null,
      mediaClassifierParserVersion: null,
      mediaOcrParserVersion: null,
      mediaClassifierProviderIdentifier: null,
      mediaClassifierModelIdentifier: null,
      mediaOcrProviderIdentifier: null,
      mediaOcrModelIdentifier: null,
      mediaClassifierSignals: [],
      mediaFitnessContexts: [],
      mediaRiskContexts: [],
      ocrTextHash: null,
      ocrTextLength: null,
      ocrModerationDecision: null,
      ocrModerationReasonCodes: [],
      mediaModerationDecision: null,
      mediaModerationReasonCodes: [],
      mediaModerationFailureCode: null,
      mediaModerationAttempts: null,
      mediaModerationLatencyMs: null,
      manualReviewDecision: null,
      manualReviewedAt: null,
      appealPendingAt: null,
      processingToken: null,
      processingLeaseExpiresAt: null,
      publicDescriptor: null,
      deliveryVersion: null,
      deliveryStartedAt: null,
      deliveryGeneratedAt: null,
      originCleanupAt: null,
      deliveryCleanupAt: null,
      retentionUntil: null,
      createdAt: input.now,
      updatedAt: input.now,
      lastTransitionAt: input.now,
      quarantinedAt: null,
      normalizedAt: null,
      moderatedAt: null,
      processingStartedAt: null,
      reviewRequiredAt: null,
      approvedAt: null,
      rejectedAt: null,
      failedAt: null,
      deletedAt: null,
    };
    this.rows.set(row.id, row);
    return row;
  }

  async markValidatedQuarantine(
    input: MarkValidatedQuarantineRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    const row = await this.getOwnedById(input.userId, input.assetId);
    if (
      !row ||
      row.state !== 'upload_pending' ||
      row.stateVersion !== input.expectedStateVersion
    ) {
      return null;
    }
    const updated: SocialMediaAssetRow = {
      ...row,
      state: 'quarantined',
      stateVersion: row.stateVersion + 1,
      validationVersion: input.source.validationVersion,
      validatedMediaType: input.source.mediaType,
      validatedByteSize: input.source.byteSize,
      sourceWidth: input.source.width,
      sourceHeight: input.source.height,
      sourcePixelCount: input.source.pixelCount,
      sourceSha256: input.source.sha256,
      updatedAt: input.now,
      lastTransitionAt: input.now,
      quarantinedAt: input.now,
    };
    this.rows.set(row.id, updated);
    return updated;
  }

  async markUploadFailed(
    input: MarkUploadFailedRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    const row = await this.getOwnedById(input.userId, input.assetId);
    if (
      !row ||
      row.state !== 'upload_pending' ||
      row.stateVersion !== input.expectedStateVersion
    ) {
      return null;
    }
    const updated: SocialMediaAssetRow = {
      ...row,
      state: 'failed',
      stateVersion: row.stateVersion + 1,
      stateReasonCode: input.reasonCode,
      retentionUntil: input.now,
      updatedAt: input.now,
      lastTransitionAt: input.now,
      failedAt: input.now,
    };
    this.rows.set(row.id, updated);
    return updated;
  }

  async deleteOwned(
    input: DeleteUploadedAssetRowInput,
  ): Promise<SocialMediaAssetRow | null> {
    const row = await this.getOwnedById(input.userId, input.assetId);
    if (
      !row ||
      row.state !== input.expectedState ||
      row.stateVersion !== input.expectedStateVersion ||
      (input.expectedProcessingToken !== null &&
        row.processingToken !== input.expectedProcessingToken)
    ) {
      return null;
    }
    const updated: SocialMediaAssetRow = {
      ...row,
      state: 'deleted',
      stateVersion: row.stateVersion + 1,
      stateReasonCode: 'user_deleted',
      processingToken: null,
      processingLeaseExpiresAt: null,
      publicDescriptor: null,
      retentionUntil: input.now,
      updatedAt: input.now,
      lastTransitionAt: input.now,
      deletedAt: input.now,
    };
    this.rows.set(row.id, updated);
    return updated;
  }

  async listExpiredPendingUploads(
    now: Date,
    limit: number,
  ): Promise<SocialMediaAssetRow[]> {
    return [...this.rows.values()]
      .filter(
        (row) =>
          row.state === 'upload_pending' &&
          row.uploadExpiresAt !== null &&
          row.uploadExpiresAt <= now,
      )
      .sort((left, right) =>
        left.uploadExpiresAt!.getTime() === right.uploadExpiresAt!.getTime()
          ? left.id.localeCompare(right.id)
          : left.uploadExpiresAt!.getTime() - right.uploadExpiresAt!.getTime(),
      )
      .slice(0, limit);
  }
}

const source: ValidatedSocialMediaSource = {
  validationVersion: 1,
  mediaType: 'image/png',
  byteSize: 4,
  width: 1,
  height: 1,
  pixelCount: 1,
  sha256: 'a'.repeat(64),
};

const validator = {
  validate: async () => source,
} as unknown as SocialMediaImageValidator;

const createService = (
  now: Date,
  storage = new DeterministicMemoryObjectStorageProvider(),
) => {
  const store = new InMemoryUploadStore();
  const clock = { value: now };
  const cleanupState = { fail: false };
  const cleanup = {
    cleanupDeletedAsset: async (userId: string, assetId: string) => {
      if (cleanupState.fail) throw new Error('cleanup unavailable');
      const row = await store.getOwnedById(userId, assetId);
      if (!row) throw new Error('missing cleanup row');
      return row;
    },
  } as unknown as SocialMediaCleanupService;
  const service = new SocialMediaUploadService(
    store,
    storage,
    validator,
    true,
    cleanup,
    () => clock.value,
  );
  return { service, store, storage, clock, cleanupState };
};

const createUpload = async (
  service: SocialMediaUploadService,
  userId: string,
  idempotencyKey = 'media-upload-00000001',
) =>
  service.createPrivateUpload(userId, {
    schemaVersion: 1,
    assetType: 'avatar',
    mediaType: 'image/png',
    byteSize: 4,
    idempotencyKey,
  });

const toSignedUpload = (
  upload: Awaited<ReturnType<typeof createUpload>>['upload'],
) => ({
  ...upload,
  expiresAt: new Date(upload.expiresAt),
});

describe('SocialMediaUploadService', () => {
  it('deduplicates identical creation and rejects idempotency key reuse', async () => {
    const { service } = createService(new Date('2026-08-02T00:00:00.000Z'));
    const userId = randomUUID();
    const first = await createUpload(service, userId);
    const replay = await createUpload(service, userId);
    expect(replay.asset.assetId).toBe(first.asset.assetId);
    expect(replay.upload.url).toBe(first.upload.url);

    await expect(
      service.createPrivateUpload(userId, {
        schemaVersion: 1,
        assetType: 'avatar',
        mediaType: 'image/jpeg',
        byteSize: 4,
        idempotencyKey: 'media-upload-00000001',
      }),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_UPLOAD_IDEMPOTENCY_KEY_REUSE',
    });
  });

  it('does not reveal a cross-owner asset', async () => {
    const { service } = createService(new Date('2026-08-02T00:00:00.000Z'));
    const upload = await createUpload(service, randomUUID());
    await expect(
      service.getOwnedAsset(randomUUID(), upload.asset.assetId),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_ASSET_NOT_FOUND' });
  });

  it('completes into private quarantine and replays duplicate delivery', async () => {
    const { service, storage } = createService(
      new Date('2026-08-02T00:00:00.000Z'),
    );
    const userId = randomUUID();
    const upload = await createUpload(service, userId);
    await storage.putSignedUpload(
      toSignedUpload(upload.upload),
      Buffer.alloc(4),
      {
        now: new Date('2026-08-02T00:01:00.000Z'),
      },
    );

    const completed = await service.completePrivateUpload(
      userId,
      upload.asset.assetId,
      { schemaVersion: 1, expectedStateVersion: 1 },
    );
    expect(completed).toMatchObject({
      state: 'quarantined',
      stateVersion: 2,
      source,
      publicDescriptor: null,
    });
    await expect(
      service.completePrivateUpload(userId, upload.asset.assetId, {
        schemaVersion: 1,
        expectedStateVersion: 1,
      }),
    ).resolves.toEqual(completed);
  });

  it('fails validation, removes the private object, and keeps it non-public', async () => {
    const failingValidator = {
      validate: async () => {
        throw new SocialMediaImageValidationError(
          'malformed_image',
          'malformed',
        );
      },
    } as unknown as SocialMediaImageValidator;
    const store = new InMemoryUploadStore();
    const storage = new DeterministicMemoryObjectStorageProvider();
    const service = new SocialMediaUploadService(
      store,
      storage,
      failingValidator,
      true,
      {
        cleanupDeletedAsset: async () => {
          throw new Error('not used');
        },
      } as unknown as SocialMediaCleanupService,
      () => new Date('2026-08-02T00:00:00.000Z'),
    );
    const userId = randomUUID();
    const upload = await createUpload(service, userId);
    await storage.putSignedUpload(
      toSignedUpload(upload.upload),
      Buffer.alloc(4),
      {
        now: new Date('2026-08-02T00:00:30.000Z'),
      },
    );

    await expect(
      service.completePrivateUpload(userId, upload.asset.assetId, {
        schemaVersion: 1,
        expectedStateVersion: 1,
      }),
    ).rejects.toMatchObject({
      code: 'SOCIAL_MEDIA_UPLOAD_VALIDATION_FAILED',
    });
    const row = store.rows.get(upload.asset.assetId)!;
    expect(row).toMatchObject({
      state: 'failed',
      stateReasonCode: 'validation_failed',
      publicDescriptor: null,
    });
    expect(storage.hasPrivateObject(row.quarantineObjectKey!)).toBe(false);
  });

  it('expires stale uploads on request and during restart recovery', async () => {
    const first = createService(new Date('2026-08-02T00:00:00.000Z'));
    const userId = randomUUID();
    const upload = await createUpload(first.service, userId);
    first.clock.value = new Date('2026-08-02T00:11:00.000Z');
    await expect(
      first.service.completePrivateUpload(userId, upload.asset.assetId, {
        schemaVersion: 1,
        expectedStateVersion: 1,
      }),
    ).rejects.toMatchObject({ code: 'SOCIAL_MEDIA_UPLOAD_EXPIRED' });
    expect(first.store.rows.get(upload.asset.assetId)?.stateReasonCode).toBe(
      'upload_expired',
    );

    const second = createService(new Date('2026-08-02T00:00:00.000Z'));
    const pending = await createUpload(
      second.service,
      userId,
      'media-upload-00000002',
    );
    second.clock.value = new Date('2026-08-02T00:11:00.000Z');
    await expect(second.service.expireStaleUploads()).resolves.toBe(1);
    expect(second.store.rows.get(pending.asset.assetId)?.state).toBe('failed');
  });

  it('persists terminal deletion before cleanup and resumes cleanup idempotently', async () => {
    const test = createService(new Date('2026-08-02T00:00:00.000Z'));
    const userId = randomUUID();
    const upload = await createUpload(test.service, userId);
    test.cleanupState.fail = true;

    await expect(
      test.service.deleteOwnedAsset(userId, upload.asset.assetId, {
        schemaVersion: 1,
        expectedStateVersion: 1,
      }),
    ).rejects.toThrow('cleanup unavailable');
    expect(test.store.rows.get(upload.asset.assetId)).toMatchObject({
      state: 'deleted',
      stateVersion: 2,
      stateReasonCode: 'user_deleted',
      publicDescriptor: null,
    });

    test.cleanupState.fail = false;
    const replay = await test.service.deleteOwnedAsset(
      userId,
      upload.asset.assetId,
      { schemaVersion: 1, expectedStateVersion: 2 },
    );
    expect(replay).toMatchObject({ state: 'deleted', stateVersion: 2 });
  });
});
