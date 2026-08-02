import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { SocialMediaImageDerivativeGenerator } from './image-derivative-generator.js';

const makeJpeg = async (width: number, height: number): Promise<Buffer> =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 18, g: 90, b: 140 },
    },
  })
    .jpeg()
    .toBuffer();

describe('SocialMediaImageDerivativeGenerator', () => {
  it('creates the bounded square avatar set and a stable average-color placeholder', async () => {
    const generated = await new SocialMediaImageDerivativeGenerator().generate({
      assetType: 'avatar',
      body: await makeJpeg(900, 600),
    });

    expect(generated).toMatchObject({
      derivativeVersion: 1,
      assetType: 'avatar',
      width: 512,
      height: 512,
      aspectRatio: 1,
      placeholder: { type: 'average_color' },
    });
    expect(generated.placeholder.value).toMatch(/^#[0-9a-f]{6}$/u);
    expect(generated.variants.map((variant) => variant.name)).toEqual([
      'avatar_64',
      'avatar_128',
      'avatar_256',
      'avatar_512',
    ]);
    expect(
      generated.variants.map(({ width, height }) => [width, height]),
    ).toEqual([
      [64, 64],
      [128, 128],
      [256, 256],
      [512, 512],
    ]);
    for (const variant of generated.variants) {
      expect(variant.contentHash).toMatch(/^[0-9a-f]{64}$/u);
      expect((await sharp(variant.body).metadata()).format).toBe('jpeg');
    }
  });

  it('creates the bounded post set without enlarging a small moderation master', async () => {
    const generated = await new SocialMediaImageDerivativeGenerator().generate({
      assetType: 'workout_post_image',
      body: await makeJpeg(400, 200),
    });

    expect(generated.variants.map((variant) => variant.name)).toEqual([
      'post_320',
      'post_640',
      'post_1080',
      'post_1440',
    ]);
    expect(
      generated.variants.map(({ width, height }) => [width, height]),
    ).toEqual([
      [320, 160],
      [400, 200],
      [400, 200],
      [400, 200],
    ]);
    expect(generated).toMatchObject({
      width: 400,
      height: 200,
      aspectRatio: 2,
    });
  });

  it('rejects non-JPEG and oversized moderation masters', async () => {
    const generator = new SocialMediaImageDerivativeGenerator();
    await expect(
      generator.generate({
        assetType: 'avatar',
        body: await sharp({
          create: {
            width: 32,
            height: 32,
            channels: 3,
            background: '#000000',
          },
        })
          .png()
          .toBuffer(),
      }),
    ).rejects.toThrow('Normalized moderation master is invalid');
    await expect(
      generator.generate({ assetType: 'avatar', body: Buffer.alloc(0) }),
    ).rejects.toThrow('invalid byte size');
  });
});
