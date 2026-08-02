import { createHash } from 'node:crypto';

import sharp, { type Sharp } from 'sharp';

import type { SocialMediaUploadType } from './upload-contracts.js';
import type { HeicDecoder } from './image-validator.js';
import {
  buildPrivateModerationMasterObjectKey,
  normalizedSocialMediaMasterSchema,
  SOCIAL_MEDIA_NORMALIZATION_VERSION,
  SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_BYTES,
  SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_DIMENSION,
  SOCIAL_MEDIA_NORMALIZED_MASTER_TYPE,
  type NormalizedSocialMediaMaster,
} from './normalization-contracts.js';

export type NormalizeSocialMediaImageInput = {
  ownerId: string;
  assetId: string;
  mediaType: SocialMediaUploadType;
  body: Buffer;
};

export type NormalizedSocialMediaImage = {
  master: NormalizedSocialMediaMaster;
  body: Buffer;
};

export type SocialMediaImageNormalizationErrorCode =
  | 'normalization_failed'
  | 'normalization_timeout'
  | 'normalization_limit_exceeded'
  | 'metadata_stripping_failed';

export class SocialMediaImageNormalizationError extends Error {
  constructor(
    readonly code: SocialMediaImageNormalizationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SocialMediaImageNormalizationError';
  }
}

const NORMALIZATION_TIMEOUT_MS = 15_000;

const withTimeout = async <T>(operation: Promise<T>): Promise<T> => {
  let timeout: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(
              new SocialMediaImageNormalizationError(
                'normalization_timeout',
                'Image normalization timed out',
              ),
            ),
          NORMALIZATION_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
};

const createInputPipeline = async (
  input: NormalizeSocialMediaImageInput,
  heicDecoder: HeicDecoder | undefined,
): Promise<Sharp> => {
  if (input.mediaType === 'image/jpeg' || input.mediaType === 'image/png') {
    return sharp(input.body, {
      failOn: 'error',
      limitInputPixels: 40_000_000,
      sequentialRead: true,
    }).rotate();
  }
  if (!heicDecoder) {
    throw new SocialMediaImageNormalizationError(
      'normalization_failed',
      'HEIC normalization decoder is unavailable',
    );
  }
  const decoded = await heicDecoder(input.body);
  if (
    decoded.width < 1 ||
    decoded.height < 1 ||
    decoded.data.length !== decoded.width * decoded.height * 4
  ) {
    throw new SocialMediaImageNormalizationError(
      'normalization_failed',
      'Decoded HEIC pixels are invalid',
    );
  }
  return sharp(Buffer.from(decoded.data), {
    raw: { width: decoded.width, height: decoded.height, channels: 4 },
    failOn: 'error',
  });
};

const normalize = async (
  input: NormalizeSocialMediaImageInput,
  heicDecoder: HeicDecoder | undefined,
): Promise<NormalizedSocialMediaImage> => {
  const pipeline = await createInputPipeline(input, heicDecoder);
  const result = await pipeline
    .resize({
      width: SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_DIMENSION,
      height: SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_DIMENSION,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .toColourspace('srgb')
    .jpeg({
      quality: 90,
      progressive: false,
      chromaSubsampling: '4:4:4',
      optimiseCoding: true,
    })
    .toBuffer({ resolveWithObject: true });

  if (
    result.data.length < 1 ||
    result.data.length > SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_BYTES ||
    result.info.width < 1 ||
    result.info.height < 1 ||
    result.info.width > SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_DIMENSION ||
    result.info.height > SOCIAL_MEDIA_NORMALIZED_MASTER_MAX_DIMENSION
  ) {
    throw new SocialMediaImageNormalizationError(
      'normalization_limit_exceeded',
      'Normalized moderation master exceeds bounded limits',
    );
  }

  const metadata = await sharp(result.data).metadata();
  if (
    metadata.format !== 'jpeg' ||
    metadata.space !== 'srgb' ||
    metadata.exif !== undefined ||
    metadata.icc !== undefined ||
    metadata.xmp !== undefined ||
    metadata.iptc !== undefined ||
    metadata.orientation !== undefined ||
    (metadata.pages ?? 1) !== 1
  ) {
    throw new SocialMediaImageNormalizationError(
      'metadata_stripping_failed',
      'Normalized moderation master retained unsupported metadata',
    );
  }

  const sha256 = createHash('sha256').update(result.data).digest('hex');
  const master = normalizedSocialMediaMasterSchema.parse({
    normalizationVersion: SOCIAL_MEDIA_NORMALIZATION_VERSION,
    objectKey: buildPrivateModerationMasterObjectKey(
      input.ownerId,
      input.assetId,
      sha256,
    ),
    mediaType: SOCIAL_MEDIA_NORMALIZED_MASTER_TYPE,
    byteSize: result.data.length,
    width: result.info.width,
    height: result.info.height,
    pixelCount: result.info.width * result.info.height,
    sha256,
  });
  return { master, body: result.data };
};

export class SocialMediaImageNormalizer {
  constructor(private readonly heicDecoder?: HeicDecoder) {}

  async normalize(
    input: NormalizeSocialMediaImageInput,
  ): Promise<NormalizedSocialMediaImage> {
    try {
      return await withTimeout(normalize(input, this.heicDecoder));
    } catch (error) {
      if (error instanceof SocialMediaImageNormalizationError) throw error;
      throw new SocialMediaImageNormalizationError(
        'normalization_failed',
        'Image could not be normalized into a private moderation master',
      );
    }
  }
}
