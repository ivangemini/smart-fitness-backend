import { createHash, randomUUID } from 'node:crypto';

import type { PrivateObjectStorageProvider } from '../../modules/object-storage/index.js';
import {
  SocialMediaImageValidationError,
  type SocialMediaImageValidator,
} from '../../modules/social-media/image-validator.js';
import {
  buildPrivateQuarantineObjectKey,
  completeSocialMediaUploadSchema,
  createSocialMediaUploadSchema,
  deleteSocialMediaAssetSchema,
  signedPrivateUploadDtoSchema,
  socialMediaOwnerAssetDtoSchema,
  SOCIAL_MEDIA_UPLOAD_VERSION,
  type SocialMediaOwnerAssetDto,
  type SignedPrivateUploadDto,
  type ValidatedSocialMediaSource,
} from '../../modules/social-media/upload-contracts.js';
import type {
  CreatePendingMediaUploadRowInput,
  DeleteUploadedAssetRowInput,
  MarkUploadFailedRowInput,
  MarkValidatedQuarantineRowInput,
  SocialMediaUploadRepository,
} from '../../repositories/social-media-upload-repository.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';

const UPLOAD_TTL_MS = 10 * 60 * 1000;
const MAX_STALE_UPLOAD_BATCH = 100;

export const SOCIAL_MEDIA_UPLOAD_ERROR_CODES = [
  'SOCIAL_MEDIA_UPLOADS_UNAVAILABLE',
  'SOCIAL_MEDIA_ASSET_NOT_FOUND',
  'SOCIAL_MEDIA_UPLOAD_IDEMPOTENCY_KEY_REUSE',
  'SOCIAL_MEDIA_UPLOAD_FINALIZED',
  'SOCIAL_MEDIA_UPLOAD_EXPIRED',
  'SOCIAL_MEDIA_UPLOAD_OBJECT_MISSING',
  'SOCIAL_MEDIA_UPLOAD_OBJECT_MISMATCH',
  'SOCIAL_MEDIA_UPLOAD_VALIDATION_FAILED',
  'SOCIAL_MEDIA_UPLOAD_STORAGE_UNAVAILABLE',
  'SOCIAL_MEDIA_UPLOAD_STALE_STATE',
] as const;
export type SocialMediaUploadErrorCode =
  (typeof SOCIAL_MEDIA_UPLOAD_ERROR_CODES)[number];

export class SocialMediaUploadServiceError extends Error {
  constructor(
    readonly code: SocialMediaUploadErrorCode,
    message: string,
    readonly validationCode?: string,
  ) {
    super(message);
    this.name = 'SocialMediaUploadServiceError';
  }
}

export type SocialMediaUploadStore = Pick<
  SocialMediaUploadRepository,
  | 'getOwnedById'
  | 'createPendingUpload'
  | 'markValidatedQuarantine'
  | 'markUploadFailed'
  | 'deleteOwned'
  | 'listExpiredPendingUploads'
>;

export type CreatePrivateUploadResult = {
  asset: SocialMediaOwnerAssetDto;
  upload: SignedPrivateUploadDto;
};

const buildRequestHash = (input: {
  assetType: string;
  mediaType: string;
  byteSize: number;
}): string =>
  createHash('sha256')
    .update(
      JSON.stringify({
        schemaVersion: SOCIAL_MEDIA_UPLOAD_VERSION,
        assetType: input.assetType,
        mediaType: input.mediaType,
        byteSize: input.byteSize,
      }),
    )
    .digest('hex');

const toIso = (value: Date | null): string | null =>
  value ? value.toISOString() : null;

const toSourceDto = (
  row: SocialMediaAssetRow,
): ValidatedSocialMediaSource | null => {
  if (
    row.validationVersion === null ||
    row.validatedMediaType === null ||
    row.validatedByteSize === null ||
    row.sourceWidth === null ||
    row.sourceHeight === null ||
    row.sourcePixelCount === null ||
    row.sourceSha256 === null
  ) {
    return null;
  }
  return {
    validationVersion: 1,
    mediaType: row.validatedMediaType,
    byteSize: row.validatedByteSize,
    width: row.sourceWidth,
    height: row.sourceHeight,
    pixelCount: row.sourcePixelCount,
    sha256: row.sourceSha256,
  };
};

export const toSocialMediaOwnerAssetDto = (
  row: SocialMediaAssetRow,
): SocialMediaOwnerAssetDto =>
  socialMediaOwnerAssetDtoSchema.parse({
    schemaVersion: 1,
    assetId: row.id,
    assetType: row.assetType,
    state: row.state,
    stateVersion: row.stateVersion,
    stateReasonCode: row.stateReasonCode,
    uploadExpiresAt: toIso(row.uploadExpiresAt),
    declaredMediaType: row.declaredMediaType,
    declaredByteSize: row.declaredByteSize,
    source: toSourceDto(row),
    publicDescriptor: row.publicDescriptor,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    quarantinedAt: toIso(row.quarantinedAt),
    failedAt: toIso(row.failedAt),
    deletedAt: toIso(row.deletedAt),
  });

const requireOwnedRow = (row: SocialMediaAssetRow | null): SocialMediaAssetRow => {
  if (!row) {
    throw new SocialMediaUploadServiceError(
      'SOCIAL_MEDIA_ASSET_NOT_FOUND',
      'Social media asset was not found',
    );
  }
  return row;
};

const requireUploadMetadata = (
  row: SocialMediaAssetRow,
): {
  objectKey: string;
  expiresAt: Date;
  mediaType: NonNullable<SocialMediaAssetRow['declaredMediaType']>;
  byteSize: number;
} => {
  if (
    row.quarantineObjectKey === null ||
    row.uploadExpiresAt === null ||
    row.declaredMediaType === null ||
    row.declaredByteSize === null
  ) {
    throw new SocialMediaUploadServiceError(
      'SOCIAL_MEDIA_UPLOAD_STALE_STATE',
      'Social media asset has no private upload metadata',
    );
  }
  return {
    objectKey: row.quarantineObjectKey,
    expiresAt: row.uploadExpiresAt,
    mediaType: row.declaredMediaType,
    byteSize: row.declaredByteSize,
  };
};

export class SocialMediaUploadService {
  constructor(
    private readonly store: SocialMediaUploadStore,
    private readonly storage: PrivateObjectStorageProvider,
    private readonly imageValidator: SocialMediaImageValidator,
    private readonly enabled: boolean,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async createPrivateUpload(
    userId: string,
    rawInput: unknown,
  ): Promise<CreatePrivateUploadResult> {
    this.assertEnabled();
    const input = createSocialMediaUploadSchema.parse(rawInput);
    const now = this.now();
    const assetId = randomUUID();
    const requestHash = buildRequestHash(input);
    const row = await this.store.createPendingUpload({
      assetId,
      userId,
      assetType: input.assetType,
      idempotencyKey: input.idempotencyKey,
      requestHash,
      quarantineObjectKey: buildPrivateQuarantineObjectKey(userId, assetId),
      uploadExpiresAt: new Date(now.getTime() + UPLOAD_TTL_MS),
      declaredMediaType: input.mediaType,
      declaredByteSize: input.byteSize,
      now,
    });
    if (
      row.requestHash !== requestHash ||
      row.assetType !== input.assetType ||
      row.declaredMediaType !== input.mediaType ||
      row.declaredByteSize !== input.byteSize
    ) {
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_IDEMPOTENCY_KEY_REUSE',
        'The idempotency key was already used for another media upload',
      );
    }
    if (row.state !== 'upload_pending') {
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_FINALIZED',
        'The idempotent media upload is already finalized',
      );
    }
    const metadata = requireUploadMetadata(row);
    if (metadata.expiresAt <= now) {
      await this.expireRow(row, now);
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_EXPIRED',
        'The private media upload has expired',
      );
    }

    try {
      const signed = await this.storage.createSignedPrivateUpload({
        objectKey: metadata.objectKey,
        contentType: metadata.mediaType,
        contentLength: metadata.byteSize,
        expiresAt: metadata.expiresAt,
      });
      return {
        asset: toSocialMediaOwnerAssetDto(row),
        upload: signedPrivateUploadDtoSchema.parse({
          schemaVersion: SOCIAL_MEDIA_UPLOAD_VERSION,
          method: signed.method,
          url: signed.url,
          headers: signed.headers,
          expiresAt: signed.expiresAt.toISOString(),
        }),
      };
    } catch (error) {
      if (error instanceof SocialMediaUploadServiceError) throw error;
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_STORAGE_UNAVAILABLE',
        'Private object storage could not create a signed upload',
      );
    }
  }

  async completePrivateUpload(
    userId: string,
    assetId: string,
    rawInput: unknown,
  ): Promise<SocialMediaOwnerAssetDto> {
    this.assertEnabled();
    const input = completeSocialMediaUploadSchema.parse(rawInput);
    const now = this.now();
    const row = requireOwnedRow(await this.store.getOwnedById(userId, assetId));
    if (row.state === 'quarantined' && toSourceDto(row)) {
      return toSocialMediaOwnerAssetDto(row);
    }
    if (row.state !== 'upload_pending') {
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_FINALIZED',
        'The private media upload cannot be completed from its current state',
      );
    }
    if (row.stateVersion !== input.expectedStateVersion) {
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_STALE_STATE',
        'The private media upload changed before completion',
      );
    }
    const metadata = requireUploadMetadata(row);
    if (metadata.expiresAt <= now) {
      await this.expireRow(row, now);
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_EXPIRED',
        'The private media upload has expired',
      );
    }

    const stored = await this.readStoredObject(metadata);
    let source: ValidatedSocialMediaSource;
    try {
      source = await this.imageValidator.validate({
        assetType: row.assetType,
        declaredMediaType: metadata.mediaType,
        declaredByteSize: metadata.byteSize,
        body: stored.body,
      });
    } catch (error) {
      if (error instanceof SocialMediaImageValidationError) {
        await this.failValidation(row, now);
        throw new SocialMediaUploadServiceError(
          'SOCIAL_MEDIA_UPLOAD_VALIDATION_FAILED',
          'Uploaded image failed authoritative validation',
          error.code,
        );
      }
      throw error;
    }

    const updated = await this.store.markValidatedQuarantine({
      assetId,
      userId,
      expectedStateVersion: row.stateVersion,
      source,
      now,
    });
    if (updated) return toSocialMediaOwnerAssetDto(updated);

    const replay = requireOwnedRow(await this.store.getOwnedById(userId, assetId));
    if (replay.state === 'quarantined' && replay.sourceSha256 === source.sha256) {
      return toSocialMediaOwnerAssetDto(replay);
    }
    throw new SocialMediaUploadServiceError(
      'SOCIAL_MEDIA_UPLOAD_STALE_STATE',
      'The private media upload changed before quarantine was recorded',
    );
  }

  async getOwnedAsset(
    userId: string,
    assetId: string,
  ): Promise<SocialMediaOwnerAssetDto> {
    return toSocialMediaOwnerAssetDto(
      requireOwnedRow(await this.store.getOwnedById(userId, assetId)),
    );
  }

  async deleteOwnedAsset(
    userId: string,
    assetId: string,
    rawInput: unknown,
  ): Promise<SocialMediaOwnerAssetDto> {
    const input = deleteSocialMediaAssetSchema.parse(rawInput);
    const now = this.now();
    const row = requireOwnedRow(await this.store.getOwnedById(userId, assetId));
    if (row.state === 'deleted') return toSocialMediaOwnerAssetDto(row);
    if (row.stateVersion !== input.expectedStateVersion) {
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_STALE_STATE',
        'The media asset changed before deletion',
      );
    }
    if (row.quarantineObjectKey) {
      try {
        await this.storage.deletePrivateObject(row.quarantineObjectKey);
      } catch {
        throw new SocialMediaUploadServiceError(
          'SOCIAL_MEDIA_UPLOAD_STORAGE_UNAVAILABLE',
          'Private object storage could not delete the media asset',
        );
      }
    }
    const deleted = await this.store.deleteOwned({
      assetId,
      userId,
      expectedState: row.state,
      expectedStateVersion: row.stateVersion,
      expectedProcessingToken:
        row.state === 'processing' ? row.processingToken : null,
      now,
    });
    if (!deleted) {
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_STALE_STATE',
        'The media asset changed before deletion completed',
      );
    }
    return toSocialMediaOwnerAssetDto(deleted);
  }

  async expireStaleUploads(limit = 25): Promise<number> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_STALE_UPLOAD_BATCH) {
      throw new Error('Stale upload batch limit is invalid');
    }
    const now = this.now();
    const rows = await this.store.listExpiredPendingUploads(now, limit);
    let expired = 0;
    for (const row of rows) {
      const updated = await this.expireRow(row, now);
      if (updated) expired += 1;
    }
    return expired;
  }

  private assertEnabled(): void {
    if (!this.enabled) {
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOADS_UNAVAILABLE',
        'Managed media uploads are not enabled',
      );
    }
  }

  private async readStoredObject(metadata: {
    objectKey: string;
    mediaType: string;
    byteSize: number;
  }) {
    try {
      const head = await this.storage.headPrivateObject(metadata.objectKey);
      if (!head) {
        throw new SocialMediaUploadServiceError(
          'SOCIAL_MEDIA_UPLOAD_OBJECT_MISSING',
          'The private uploaded object was not found',
        );
      }
      if (
        head.contentType !== metadata.mediaType ||
        head.contentLength !== metadata.byteSize
      ) {
        throw new SocialMediaUploadServiceError(
          'SOCIAL_MEDIA_UPLOAD_OBJECT_MISMATCH',
          'The private uploaded object does not match its signed scope',
        );
      }
      const stored = await this.storage.getPrivateObject(
        metadata.objectKey,
        metadata.byteSize,
      );
      if (!stored) {
        throw new SocialMediaUploadServiceError(
          'SOCIAL_MEDIA_UPLOAD_OBJECT_MISSING',
          'The private uploaded object was not found',
        );
      }
      return stored;
    } catch (error) {
      if (error instanceof SocialMediaUploadServiceError) throw error;
      throw new SocialMediaUploadServiceError(
        'SOCIAL_MEDIA_UPLOAD_STORAGE_UNAVAILABLE',
        'Private object storage could not read the uploaded object',
      );
    }
  }

  private async failValidation(
    row: SocialMediaAssetRow,
    now: Date,
  ): Promise<void> {
    if (row.quarantineObjectKey) {
      try {
        await this.storage.deletePrivateObject(row.quarantineObjectKey);
      } catch {
        // The asset remains private and retention cleanup can retry deletion.
      }
    }
    await this.store.markUploadFailed({
      assetId: row.id,
      userId: row.userId,
      expectedStateVersion: row.stateVersion,
      reasonCode: 'validation_failed',
      now,
    });
  }

  private async expireRow(
    row: SocialMediaAssetRow,
    now: Date,
  ): Promise<SocialMediaAssetRow | null> {
    if (row.quarantineObjectKey) {
      try {
        await this.storage.deletePrivateObject(row.quarantineObjectKey);
      } catch {
        return null;
      }
    }
    return this.store.markUploadFailed({
      assetId: row.id,
      userId: row.userId,
      expectedStateVersion: row.stateVersion,
      reasonCode: 'upload_expired',
      now,
    });
  }
}
