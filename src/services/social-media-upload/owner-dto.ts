import {
  socialMediaOwnerAssetDtoSchema,
  type SocialMediaOwnerAssetDto,
  type ValidatedSocialMediaSource,
} from '../../modules/social-media/upload-contracts.js';
import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';

const toIso = (value: Date | null): string | null =>
  value ? value.toISOString() : null;

export const getValidatedSocialMediaSource = (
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
    source: getValidatedSocialMediaSource(row),
    publicDescriptor: row.publicDescriptor,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    quarantinedAt: toIso(row.quarantinedAt),
    failedAt: toIso(row.failedAt),
    deletedAt: toIso(row.deletedAt),
  });
