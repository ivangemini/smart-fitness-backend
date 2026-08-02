import { createHash } from 'node:crypto';

import sharp from 'sharp';

import type { SocialMediaAssetType } from './contracts.js';
import {
  getSocialMediaVariantSpecs,
  SOCIAL_MEDIA_DERIVATIVE_VERSION,
  type GeneratedSocialMediaDerivativeBundle,
  type GeneratedSocialMediaVariant,
  type SocialMediaVariantSpec,
} from './derivative-contracts.js';

const MAX_MASTER_BYTES = 8 * 1024 * 1024;
const MAX_MASTER_DIMENSION = 2048;
const MAX_MASTER_PIXELS = MAX_MASTER_DIMENSION * MAX_MASTER_DIMENSION;
const JPEG_QUALITY = 82;

export type GenerateSocialMediaDerivativesInput = {
  assetType: SocialMediaAssetType;
  body: Buffer;
};

const toHex = (value: number): string =>
  Math.min(255, Math.max(0, Math.round(value)))
    .toString(16)
    .padStart(2, '0');

const generateAverageColor = async (body: Buffer): Promise<string> => {
  const { data, info } = await sharp(body, {
    failOn: 'error',
    limitInputPixels: MAX_MASTER_PIXELS,
  })
    .resize(1, 1, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels < 3 || data.length < 3) {
    throw new Error('Derivative placeholder could not be generated');
  }
  return `#${toHex(data[0] ?? 0)}${toHex(data[1] ?? 0)}${toHex(data[2] ?? 0)}`;
};

const renderVariant = async (
  body: Buffer,
  spec: SocialMediaVariantSpec,
): Promise<GeneratedSocialMediaVariant> => {
  const pipeline = sharp(body, {
    failOn: 'error',
    limitInputPixels: MAX_MASTER_PIXELS,
  });
  const resized =
    spec.fit === 'cover'
      ? pipeline.resize(spec.width, spec.height ?? spec.width, {
          fit: 'cover',
          position: 'centre',
        })
      : pipeline.resize({
          width: spec.width,
          fit: 'inside',
          withoutEnlargement: true,
        });
  const { data, info } = await resized
    .flatten({ background: '#000000' })
    .toColourspace('srgb')
    .jpeg({
      quality: JPEG_QUALITY,
      progressive: true,
      chromaSubsampling: '4:2:0',
      mozjpeg: true,
    })
    .toBuffer({ resolveWithObject: true });
  if (!info.width || !info.height || info.format !== 'jpeg') {
    throw new Error('Generated media variant metadata is invalid');
  }
  return {
    name: spec.name,
    width: info.width,
    height: info.height,
    contentHash: createHash('sha256').update(data).digest('hex'),
    body: data,
  };
};

export class SocialMediaImageDerivativeGenerator {
  async generate(
    input: GenerateSocialMediaDerivativesInput,
  ): Promise<GeneratedSocialMediaDerivativeBundle> {
    if (input.body.length < 1 || input.body.length > MAX_MASTER_BYTES) {
      throw new Error('Normalized moderation master has an invalid byte size');
    }
    const metadata = await sharp(input.body, {
      failOn: 'error',
      limitInputPixels: MAX_MASTER_PIXELS,
    }).metadata();
    if (
      metadata.format !== 'jpeg' ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > MAX_MASTER_DIMENSION ||
      metadata.height > MAX_MASTER_DIMENSION
    ) {
      throw new Error('Normalized moderation master is invalid');
    }
    const variants = await Promise.all(
      getSocialMediaVariantSpecs(input.assetType).map((spec) =>
        renderVariant(input.body, spec),
      ),
    );
    const largest = variants.at(-1);
    if (!largest) throw new Error('No media derivatives were generated');
    return {
      derivativeVersion: SOCIAL_MEDIA_DERIVATIVE_VERSION,
      assetType: input.assetType,
      width: largest.width,
      height: largest.height,
      aspectRatio: largest.width / largest.height,
      placeholder: {
        type: 'average_color',
        value: await generateAverageColor(input.body),
      },
      variants,
    };
  }
}
