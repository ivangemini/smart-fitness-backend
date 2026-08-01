import type { SocialMediaUploadType } from './upload-contracts.js';

export type ImageSignatureResult = {
  mediaType: SocialMediaUploadType;
  width: number;
  height: number;
};

export type ImageSignatureErrorCode =
  'unsupported_container' | 'animated_image' | 'malformed_container';

export class ImageSignatureError extends Error {
  constructor(
    readonly code: ImageSignatureErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ImageSignatureError';
  }
}

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const GIF_87A = Buffer.from('GIF87a', 'ascii');
const GIF_89A = Buffer.from('GIF89a', 'ascii');
const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);
const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
]);
const HEIF_BRANDS = new Set(['mif1', 'msf1']);
const AVIF_BRANDS = new Set(['avif', 'avis']);

const readAscii = (buffer: Buffer, offset: number, length: number): string =>
  buffer.toString('ascii', offset, offset + length);

const ensureDimensions = (width: number, height: number): void => {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1
  ) {
    throw new ImageSignatureError(
      'malformed_container',
      'Image dimensions are missing or invalid',
    );
  }
};

const parsePng = (buffer: Buffer): ImageSignatureResult => {
  let offset = PNG_SIGNATURE.length;
  let width: number | null = null;
  let height: number | null = null;
  let sawImageData = false;
  let sawEnd = false;

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = readAscii(buffer, offset + 4, 4);
    const dataStart = offset + 8;
    const nextOffset = dataStart + length + 4;
    if (nextOffset > buffer.length || nextOffset <= offset) {
      throw new ImageSignatureError(
        'malformed_container',
        'PNG chunk exceeds the uploaded object',
      );
    }
    if (type === 'IHDR') {
      if (offset !== PNG_SIGNATURE.length || length !== 13 || width !== null) {
        throw new ImageSignatureError(
          'malformed_container',
          'PNG IHDR chunk is invalid',
        );
      }
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      ensureDimensions(width, height);
    } else if (type === 'acTL') {
      throw new ImageSignatureError(
        'animated_image',
        'Animated PNG uploads are not supported',
      );
    } else if (type === 'IDAT') {
      sawImageData = true;
    } else if (type === 'IEND') {
      if (length !== 0) {
        throw new ImageSignatureError(
          'malformed_container',
          'PNG IEND chunk is invalid',
        );
      }
      sawEnd = true;
      offset = nextOffset;
      break;
    }
    offset = nextOffset;
  }

  if (width === null || height === null || !sawImageData || !sawEnd) {
    throw new ImageSignatureError(
      'malformed_container',
      'PNG structure is incomplete',
    );
  }
  if (offset !== buffer.length) {
    throw new ImageSignatureError(
      'malformed_container',
      'PNG contains trailing bytes after IEND',
    );
  }
  return { mediaType: 'image/png', width, height };
};

const parseJpeg = (buffer: Buffer): ImageSignatureResult => {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    throw new ImageSignatureError(
      'malformed_container',
      'JPEG start marker is missing',
    );
  }
  let offset = 2;
  while (offset < buffer.length) {
    while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
    if (offset >= buffer.length) break;
    const marker = buffer[offset]!;
    offset += 1;
    if (marker === 0xd9) break;
    if (marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > buffer.length) break;
    const length = buffer.readUInt16BE(offset);
    if (length < 2 || offset + length > buffer.length) {
      throw new ImageSignatureError(
        'malformed_container',
        'JPEG segment length is invalid',
      );
    }
    if (JPEG_SOF_MARKERS.has(marker)) {
      if (length < 8) {
        throw new ImageSignatureError(
          'malformed_container',
          'JPEG frame header is incomplete',
        );
      }
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      ensureDimensions(width, height);
      return { mediaType: 'image/jpeg', width, height };
    }
    offset += length;
  }
  throw new ImageSignatureError(
    'malformed_container',
    'JPEG frame dimensions were not found',
  );
};

const parseFtypBrands = (buffer: Buffer): string[] => {
  if (buffer.length < 16) {
    throw new ImageSignatureError(
      'malformed_container',
      'HEIF file type box is incomplete',
    );
  }
  const boxSize = buffer.readUInt32BE(0);
  if (
    boxSize < 16 ||
    boxSize > buffer.length ||
    readAscii(buffer, 4, 4) !== 'ftyp'
  ) {
    throw new ImageSignatureError(
      'malformed_container',
      'HEIF file type box is invalid',
    );
  }
  const brands = [readAscii(buffer, 8, 4)];
  for (let offset = 16; offset + 4 <= boxSize; offset += 4) {
    brands.push(readAscii(buffer, offset, 4));
  }
  return brands;
};

const findHeifDimensions = (
  buffer: Buffer,
): { width: number; height: number } => {
  for (let typeOffset = 4; typeOffset + 16 <= buffer.length; typeOffset += 1) {
    if (readAscii(buffer, typeOffset, 4) !== 'ispe') continue;
    const boxStart = typeOffset - 4;
    const boxSize = buffer.readUInt32BE(boxStart);
    if (boxSize < 20 || boxStart + boxSize > buffer.length) continue;
    const width = buffer.readUInt32BE(typeOffset + 8);
    const height = buffer.readUInt32BE(typeOffset + 12);
    ensureDimensions(width, height);
    return { width, height };
  }
  throw new ImageSignatureError(
    'malformed_container',
    'HEIF spatial dimensions were not found',
  );
};

const parseHeif = (buffer: Buffer): ImageSignatureResult => {
  const brands = parseFtypBrands(buffer);
  if (brands.some((brand) => AVIF_BRANDS.has(brand))) {
    throw new ImageSignatureError(
      'unsupported_container',
      'AVIF uploads are not supported',
    );
  }
  const hasHeicBrand = brands.some((brand) => HEIC_BRANDS.has(brand));
  const hasHeifBrand = brands.some((brand) => HEIF_BRANDS.has(brand));
  if (!hasHeicBrand && !hasHeifBrand) {
    throw new ImageSignatureError(
      'unsupported_container',
      'HEIF compression brand is not supported',
    );
  }
  const dimensions = findHeifDimensions(buffer);
  return {
    mediaType: hasHeicBrand ? 'image/heic' : 'image/heif',
    ...dimensions,
  };
};

export const detectImageSignature = (buffer: Buffer): ImageSignatureResult => {
  if (
    buffer.subarray(0, 6).equals(GIF_87A) ||
    buffer.subarray(0, 6).equals(GIF_89A)
  ) {
    throw new ImageSignatureError(
      'animated_image',
      'GIF uploads are not supported',
    );
  }
  if (buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return parsePng(buffer);
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    return parseJpeg(buffer);
  }
  if (buffer.length >= 12 && readAscii(buffer, 4, 4) === 'ftyp') {
    return parseHeif(buffer);
  }
  throw new ImageSignatureError(
    'unsupported_container',
    'Image container is not supported',
  );
};
