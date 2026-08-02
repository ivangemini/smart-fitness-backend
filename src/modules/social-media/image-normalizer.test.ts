import { randomUUID } from 'node:crypto';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { SocialMediaImageNormalizer } from './image-normalizer.js';
import { SOCIAL_MEDIA_NORMALIZATION_VERSION } from './normalization-contracts.js';

const ids = () => ({ ownerId: randomUUID(), assetId: randomUUID() });

describe('SocialMediaImageNormalizer', () => {
  it('normalizes orientation, converts to sRGB, and strips metadata', async () => {
    const input = await sharp({
      create: {
        width: 2,
        height: 3,
        channels: 3,
        background: { r: 20, g: 40, b: 60 },
      },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

    const result = await new SocialMediaImageNormalizer().normalize({
      ...ids(),
      mediaType: 'image/jpeg',
      body: input,
    });
    const metadata = await sharp(result.body).metadata();

    expect(result.master).toMatchObject({
      normalizationVersion: SOCIAL_MEDIA_NORMALIZATION_VERSION,
      mediaType: 'image/jpeg',
      width: 3,
      height: 2,
      pixelCount: 6,
    });
    expect(result.master.objectKey).toContain(result.master.sha256);
    expect(metadata).toMatchObject({
      format: 'jpeg',
      width: 3,
      height: 2,
      space: 'srgb',
      hasAlpha: false,
      pages: 1,
    });
    expect(metadata.exif).toBeUndefined();
    expect(metadata.icc).toBeUndefined();
    expect(metadata.xmp).toBeUndefined();
    expect(metadata.iptc).toBeUndefined();
    expect(metadata.orientation).toBeUndefined();
  });

  it('flattens alpha and bounds the moderation master dimensions', async () => {
    const input = await sharp({
      create: {
        width: 4096,
        height: 1024,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 0.2 },
      },
    })
      .png()
      .toBuffer();
    const result = await new SocialMediaImageNormalizer().normalize({
      ...ids(),
      mediaType: 'image/png',
      body: input,
    });

    expect(result.master.width).toBe(2048);
    expect(result.master.height).toBe(512);
    expect((await sharp(result.body).metadata()).hasAlpha).toBe(false);
  });

  it('uses the injected HEIC decoder and produces the same private JPEG contract', async () => {
    const decoder = async () => ({
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255,
      ]),
    });
    const result = await new SocialMediaImageNormalizer(decoder).normalize({
      ...ids(),
      mediaType: 'image/heic',
      body: Buffer.from('bounded-heic-container'),
    });

    expect(result.master).toMatchObject({
      mediaType: 'image/jpeg',
      width: 2,
      height: 2,
      pixelCount: 4,
    });
    expect((await sharp(result.body).metadata()).format).toBe('jpeg');
  });

  it('fails closed when HEIC normalization has no decoder', async () => {
    await expect(
      new SocialMediaImageNormalizer().normalize({
        ...ids(),
        mediaType: 'image/heif',
        body: Buffer.from('heif'),
      }),
    ).rejects.toMatchObject({ code: 'normalization_failed' });
  });
});
