import { readFileSync, writeFileSync } from 'node:fs';

const replaceOnce = (path, expected, replacement, label) => {
  const source = readFileSync(path, 'utf8');
  if (!source.includes(expected)) {
    throw new Error(`${label}: expected source was not found in ${path}`);
  }
  writeFileSync(path, source.replace(expected, replacement));
};

replaceOnce(
  'src/services/social-media-upload/social-media-upload-service.ts',
  `  signedPrivateUploadDtoSchema,
  socialMediaOwnerAssetDtoSchema,
  SOCIAL_MEDIA_UPLOAD_VERSION,`,
  `  signedPrivateUploadDtoSchema,
  SOCIAL_MEDIA_UPLOAD_VERSION,`,
  'remove inline owner DTO schema import',
);
replaceOnce(
  'src/services/social-media-upload/social-media-upload-service.ts',
  `import type {
  CreatePendingMediaUploadRowInput,
  DeleteUploadedAssetRowInput,
  MarkUploadFailedRowInput,
  MarkValidatedQuarantineRowInput,
  SocialMediaUploadRepository,
} from '../../repositories/social-media-upload-repository.js';`,
  `import type { SocialMediaUploadRepository } from '../../repositories/social-media-upload-repository.js';`,
  'remove obsolete upload repository type imports',
);
replaceOnce(
  'src/services/social-media-upload/social-media-upload-service.ts',
  `import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';

const UPLOAD_TTL_MS`,
  `import type { SocialMediaAssetRow } from '../../schema/social-media-assets.js';
import {
  getValidatedSocialMediaSource,
  toSocialMediaOwnerAssetDto,
} from './owner-dto.js';

const UPLOAD_TTL_MS`,
  'owner DTO mapper import',
);
replaceOnce(
  'src/services/social-media-upload/social-media-upload-service.ts',
  `const toIso = (value: Date | null): string | null =>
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

`,
  '',
  'remove inline owner DTO mapper',
);
replaceOnce(
  'src/services/social-media-upload/social-media-upload-service.ts',
  `if (row.state === 'quarantined' && toSourceDto(row)) {`,
  `if (row.state === 'quarantined' && getValidatedSocialMediaSource(row)) {`,
  'validated source replay check',
);

replaceOnce(
  'src/services/social-media-upload/index.ts',
  `export * from './social-media-upload-service.js';`,
  `export * from './owner-dto.js';
export * from './social-media-upload-service.js';`,
  'owner DTO export',
);

replaceOnce(
  'src/services/social-media-upload/social-media-upload-service.test.ts',
  `import type { SocialMediaImageValidator } from '../../modules/social-media/image-validator.js';`,
  `import {
  SocialMediaImageValidationError,
  type SocialMediaImageValidator,
} from '../../modules/social-media/image-validator.js';`,
  'validation error test import',
);
replaceOnce(
  'src/services/social-media-upload/social-media-upload-service.test.ts',
  `    const failingValidator = {
      validate: async () => {
        const error = new Error('malformed') as Error & { code: string };
        error.name = 'SocialMediaImageValidationError';
        error.code = 'malformed_image';
        throw error;
      },
    } as unknown as SocialMediaImageValidator;`,
  `    const failingValidator = {
      validate: async () => {
        throw new SocialMediaImageValidationError(
          'malformed_image',
          'malformed',
        );
      },
    } as unknown as SocialMediaImageValidator;`,
  'validation failure fixture',
);
