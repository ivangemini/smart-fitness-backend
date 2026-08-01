import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { detectImageSignature } from './image-signatures.js';
import {
  SocialMediaImageValidationError,
  SocialMediaImageValidator,
} from './image-validator.js';

const buildHeif = (
  majorBrand: string,
  width: number,
  height: number,
  compatibleBrands: string[] = ['mif1', majorBrand],
): Buffer => {
  const ftypSize = 16 + compatibleBrands.length * 4;
  const ftyp = Buffer.alloc(ftypSize);
  ftyp.writeUInt32BE(ftypSize, 0);
  ftyp.write('ftyp', 4, 'ascii');
  ftyp.write(majorBrand, 8, 'ascii');
  ftyp.writeUInt32BE(0, 12);
  compatibleBrands.forEach((brand, index) => {
    ftyp.write(brand, 16 + index * 4, 'ascii');
  });
  const ispe = Buffer.alloc(20);
  ispe.writeUInt32BE(20, 0);
  ispe.write('ispe', 4, 'ascii');
  ispe.writeUInt32BE(0, 8);
  ispe.writeUInt32BE(width, 12);
  ispe.writeUInt32BE(height, 16);
  return Buffer.concat([ftyp, ispe]);
};

const insertPngChunk = (png: Buffer, type: string, data: Buffer): Buffer => {
  const idatOffset = png.indexOf(Buffer.from('IDAT', 'ascii')) - 4;
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 'ascii');
  data.copy(chunk, 8);
  chunk.writeUInt32BE(0, 8 + data.length);
  return Buffer.concat([
    png.subarray(0, idatOffset),
    chunk,
    png.subarray(idatOffset),
  ]);
};

describe('SocialMediaImageValidator', () => {
  it('validates and really decodes bounded JPEG and PNG images', async () => {
    const validator = new SocialMediaImageValidator();
    const jpeg = await sharp({
      create: {
        width: 3,
        height: 2,
        channels: 3,
        background: { r: 20, g: 40, b: 60 },
      },
    })
      .jpeg()
      .toBuffer();
    const png = await sharp({
      create: {
        width: 2,
        height: 4,
        channels: 4,
        background: { r: 20, g: 40, b: 60, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    await expect(
      validator.validate({
        assetType: 'avatar',
        declaredMediaType: 'image/jpeg',
        declaredByteSize: jpeg.length,
        body: jpeg,
      }),
    ).resolves.toMatchObject({
      validationVersion: 1,
      mediaType: 'image/jpeg',
      width: 3,
      height: 2,
      pixelCount: 6,
    });
    await expect(
      validator.validate({
        assetType: 'workout_post_image',
        declaredMediaType: 'image/png',
        declaredByteSize: png.length,
        body: png,
      }),
    ).resolves.toMatchObject({
      mediaType: 'image/png',
      width: 2,
      height: 4,
      pixelCount: 8,
    });
  });

  it('accepts HEIC/HEIF only after bounded preflight and decoder output match', async () => {
    const heic = buildHeif('heic', 2, 3);
    const validator = new SocialMediaImageValidator(async () => ({
      width: 2,
      height: 3,
      data: new Uint8ClampedArray(2 * 3 * 4),
    }));
    await expect(
      validator.validate({
        assetType: 'avatar',
        declaredMediaType: 'image/heif',
        declaredByteSize: heic.length,
        body: heic,
      }),
    ).resolves.toMatchObject({
      mediaType: 'image/heic',
      width: 2,
      height: 3,
    });

    const mismatched = new SocialMediaImageValidator(async () => ({
      width: 1,
      height: 1,
      data: new Uint8ClampedArray(4),
    }));
    await expect(
      mismatched.validate({
        assetType: 'avatar',
        declaredMediaType: 'image/heic',
        declaredByteSize: heic.length,
        body: heic,
      }),
    ).rejects.toMatchObject({ code: 'decode_failed' });
  });

  it('rejects GIF, APNG, AVIF, MIME mismatch, and unsupported containers', async () => {
    const validator = new SocialMediaImageValidator();
    const png = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const apng = insertPngChunk(png, 'acTL', Buffer.alloc(8));
    const cases = [
      {
        body: Buffer.from('GIF89a', 'ascii'),
        mediaType: 'image/png',
        code: 'animated_image',
      },
      { body: apng, mediaType: 'image/png', code: 'animated_image' },
      {
        body: buildHeif('avif', 2, 2, ['mif1', 'avif']),
        mediaType: 'image/heif',
        code: 'unsupported_container',
      },
      { body: png, mediaType: 'image/jpeg', code: 'signature_mismatch' },
      {
        body: Buffer.from('not-an-image'),
        mediaType: 'image/png',
        code: 'unsupported_container',
      },
    ] as const;

    for (const testCase of cases) {
      await expect(
        validator.validate({
          assetType: 'avatar',
          declaredMediaType: testCase.mediaType,
          declaredByteSize: testCase.body.length,
          body: testCase.body,
        }),
      ).rejects.toMatchObject({ code: testCase.code });
    }
  });

  it('rejects byte, dimension, and pixel bombs before decoding', async () => {
    const validator = new SocialMediaImageValidator();
    const png = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const dimensionBomb = Buffer.from(png);
    dimensionBomb.writeUInt32BE(12_001, 16);
    dimensionBomb.writeUInt32BE(2, 20);
    const pixelBomb = Buffer.from(png);
    pixelBomb.writeUInt32BE(8_000, 16);
    pixelBomb.writeUInt32BE(8_000, 20);

    await expect(
      validator.validate({
        assetType: 'avatar',
        declaredMediaType: 'image/png',
        declaredByteSize: png.length + 1,
        body: png,
      }),
    ).rejects.toMatchObject({ code: 'byte_limit_exceeded' });
    await expect(
      validator.validate({
        assetType: 'avatar',
        declaredMediaType: 'image/png',
        declaredByteSize: dimensionBomb.length,
        body: dimensionBomb,
      }),
    ).rejects.toMatchObject({ code: 'dimension_limit_exceeded' });
    await expect(
      validator.validate({
        assetType: 'avatar',
        declaredMediaType: 'image/png',
        declaredByteSize: pixelBomb.length,
        body: pixelBomb,
      }),
    ).rejects.toMatchObject({ code: 'pixel_limit_exceeded' });
  });

  it('rejects malformed bytes that pass a signature but fail real decoding', async () => {
    const validator = new SocialMediaImageValidator();
    const png = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const corrupted = Buffer.from(png);
    const idat = corrupted.indexOf(Buffer.from('IDAT', 'ascii'));
    corrupted.fill(0xff, idat + 4, Math.min(idat + 12, corrupted.length));

    expect(detectImageSignature(corrupted)).toMatchObject({
      mediaType: 'image/png',
      width: 2,
      height: 2,
    });
    await expect(
      validator.validate({
        assetType: 'avatar',
        declaredMediaType: 'image/png',
        declaredByteSize: corrupted.length,
        body: corrupted,
      }),
    ).rejects.toBeInstanceOf(SocialMediaImageValidationError);
  });
});
