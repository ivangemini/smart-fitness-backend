import { createHash } from 'node:crypto';

import sharp from 'sharp';

import type { SocialMediaAssetType } from './contracts.js';
import {
  detectImageSignature,
  ImageSignatureError,
} from './image-signatures.js';
import {
  SOCIAL_MEDIA_UPLOAD_LIMITS,
  SOCIAL_MEDIA_VALIDATION_VERSION,
  type SocialMediaUploadType,
  type ValidatedSocialMediaSource,
} from './upload-contracts.js';

export type DecodedHeicImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type HeicDecoder = (buffer: Buffer) => Promise<DecodedHeicImage>;

export type ValidateSocialMediaImageInput = {
  assetType: SocialMediaAssetType;
  declaredMediaType: SocialMediaUploadType;
  declaredByteSize: number;
  body: Buffer;
};

export type SocialMediaImageValidationErrorCode =
  | 'unsupported_container'
  | 'animated_image'
  | 'signature_mismatch'
  | 'byte_limit_exceeded'
  | 'pixel_limit_exceeded'
  | 'dimension_limit_exceeded'
  | 'malformed_image'
  | 'decode_failed'
  | 'decode_timeout';

export class SocialMediaImageValidationError extends Error {
  constructor(
    readonly code: SocialMediaImageValidationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SocialMediaImageValidationError';
  }
}

const DECODE_TIMEOUT_MS = 10_000;

const withTimeout = async <T>(
  operation: Promise<T>,
  timeoutMs: number,
): Promise<T> => {
  let timeout: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(
              new SocialMediaImageValidationError(
                'decode_timeout',
                'Image decoding timed out',
              ),
            ),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
};

const mediaTypesMatch = (
  declared: SocialMediaUploadType,
  detected: SocialMediaUploadType,
): boolean => {
  if (declared === detected) return true;
  return (
    (declared === 'image/heic' || declared === 'image/heif') &&
    (detected === 'image/heic' || detected === 'image/heif')
  );
};

const decodeRasterImage = async (
  body: Buffer,
  expectedFormat: 'jpeg' | 'png',
  maxPixels: number,
): Promise<void> => {
  const image = sharp(body, {
    failOn: 'error',
    limitInputPixels: maxPixels,
    sequentialRead: true,
  });
  const metadata = await image.metadata();
  if (metadata.format !== expectedFormat || (metadata.pages ?? 1) !== 1) {
    throw new SocialMediaImageValidationError(
      'decode_failed',
      'Decoded image format or page count is invalid',
    );
  }
  await image
    .clone()
    .rotate()
    .resize(1, 1)
    .toColourspace('srgb')
    .raw()
    .toBuffer();
};

const decodeHeicImage = async (
  body: Buffer,
  expectedWidth: number,
  expectedHeight: number,
  decoder: HeicDecoder | undefined,
): Promise<void> => {
  if (!decoder) {
    throw new SocialMediaImageValidationError(
      'decode_failed',
      'HEIC decoder is unavailable',
    );
  }
  const decoded = await decoder(body);
  if (
    decoded.width !== expectedWidth ||
    decoded.height !== expectedHeight ||
    decoded.data.length !== decoded.width * decoded.height * 4
  ) {
    throw new SocialMediaImageValidationError(
      'decode_failed',
      'HEIC decoded pixels do not match the container dimensions',
    );
  }
};

export class SocialMediaImageValidator {
  constructor(private readonly heicDecoder?: HeicDecoder) {}

  async validate(
    input: ValidateSocialMediaImageInput,
  ): Promise<ValidatedSocialMediaSource> {
    const limits = SOCIAL_MEDIA_UPLOAD_LIMITS[input.assetType];
    if (
      input.body.length !== input.declaredByteSize ||
      input.declaredByteSize > limits.maxBytes
    ) {
      throw new SocialMediaImageValidationError(
        'byte_limit_exceeded',
        'Uploaded image byte length is invalid',
      );
    }

    let signature: ReturnType<typeof detectImageSignature>;
    try {
      signature = detectImageSignature(input.body);
    } catch (error) {
      if (error instanceof ImageSignatureError) {
        throw new SocialMediaImageValidationError(
          error.code === 'malformed_container' ? 'malformed_image' : error.code,
          error.message,
        );
      }
      throw error;
    }
    if (!mediaTypesMatch(input.declaredMediaType, signature.mediaType)) {
      throw new SocialMediaImageValidationError(
        'signature_mismatch',
        'Declared image media type does not match the file signature',
      );
    }

    const pixelCount = signature.width * signature.height;
    if (
      signature.width > limits.maxDimension ||
      signature.height > limits.maxDimension
    ) {
      throw new SocialMediaImageValidationError(
        'dimension_limit_exceeded',
        'Uploaded image dimensions exceed the bounded limit',
      );
    }
    if (!Number.isSafeInteger(pixelCount) || pixelCount > limits.maxPixels) {
      throw new SocialMediaImageValidationError(
        'pixel_limit_exceeded',
        'Uploaded image pixel count exceeds the bounded limit',
      );
    }

    try {
      const decode =
        signature.mediaType === 'image/jpeg'
          ? decodeRasterImage(input.body, 'jpeg', limits.maxPixels)
          : signature.mediaType === 'image/png'
            ? decodeRasterImage(input.body, 'png', limits.maxPixels)
            : decodeHeicImage(
                input.body,
                signature.width,
                signature.height,
                this.heicDecoder,
              );
      await withTimeout(decode, DECODE_TIMEOUT_MS);
    } catch (error) {
      if (error instanceof SocialMediaImageValidationError) throw error;
      throw new SocialMediaImageValidationError(
        'decode_failed',
        'Image bytes could not be decoded',
      );
    }

    return {
      validationVersion: SOCIAL_MEDIA_VALIDATION_VERSION,
      mediaType: signature.mediaType,
      byteSize: input.body.length,
      width: signature.width,
      height: signature.height,
      pixelCount,
      sha256: createHash('sha256').update(input.body).digest('hex'),
    };
  }
}
