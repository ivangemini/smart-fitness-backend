import { constants } from 'node:fs';
import {
  lstat,
  open,
  realpath,
  stat,
  type FileHandle,
} from 'node:fs/promises';
import {
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path';

import { AMAZON_REKOGNITION_OCR_MAX_IMAGE_BYTES } from '../amazon-rekognition/index.js';
import {
  SocialMediaImageValidator,
  SOCIAL_MEDIA_UPLOAD_LIMITS,
  type SocialMediaAssetType,
} from '../social-media/index.js';
import {
  mediaCalibrationManifestSchema,
  type MediaCalibrationManifest,
} from './contracts.js';
import type { MediaCalibrationImage } from './runner.js';

export const MEDIA_CALIBRATION_MAX_MANIFEST_BYTES = 256 * 1024;

export const MEDIA_CALIBRATION_FILESYSTEM_ERROR_CODES = [
  'invalid_root',
  'invalid_path',
  'invalid_file',
  'file_too_large',
  'invalid_manifest',
  'invalid_image',
] as const;
export type MediaCalibrationFilesystemErrorCode =
  (typeof MEDIA_CALIBRATION_FILESYSTEM_ERROR_CODES)[number];

export class MediaCalibrationFilesystemError extends Error {
  constructor(readonly code: MediaCalibrationFilesystemErrorCode) {
    super('Media calibration filesystem operation failed');
    this.name = 'MediaCalibrationFilesystemError';
  }
}

export type MediaCalibrationCorpus = {
  manifest: MediaCalibrationManifest;
  readImage(input: {
    imagePath: string;
    assetType: SocialMediaAssetType;
  }): Promise<MediaCalibrationImage>;
};

const safeRelativePath = (value: string, extension: RegExp): boolean => {
  if (!value || isAbsolute(value) || value.includes('\\')) return false;
  const segments = value.split('/');
  return (
    segments.every(
      (segment) => Boolean(segment) && segment !== '.' && segment !== '..',
    ) && extension.test(value)
  );
};

const isContained = (root: string, target: string): boolean => {
  const path = relative(root, target);
  return path === '' || (!path.startsWith(`..${sep}`) && path !== '..');
};

const closeQuietly = async (handle: FileHandle | undefined): Promise<void> => {
  try {
    await handle?.close();
  } catch {
    // Nothing sensitive is surfaced from cleanup failures.
  }
};

const readBoundedRegularFile = async (
  root: string,
  relativePath: string,
  maximumBytes: number,
): Promise<Buffer> => {
  const target = resolve(root, relativePath);
  if (!isContained(root, target)) {
    throw new MediaCalibrationFilesystemError('invalid_path');
  }

  let current = root;
  for (const segment of relativePath.split('/')) {
    current = join(current, segment);
    let metadata;
    try {
      metadata = await lstat(current);
    } catch {
      throw new MediaCalibrationFilesystemError('invalid_file');
    }
    if (metadata.isSymbolicLink()) {
      throw new MediaCalibrationFilesystemError('invalid_path');
    }
  }

  let handle: FileHandle | undefined;
  try {
    handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    const metadata = await handle.stat();
    if (!metadata.isFile() || metadata.size < 1) {
      throw new MediaCalibrationFilesystemError('invalid_file');
    }
    if (metadata.size > maximumBytes) {
      throw new MediaCalibrationFilesystemError('file_too_large');
    }
    const body = await handle.readFile();
    if (body.length !== metadata.size || body.length > maximumBytes) {
      throw new MediaCalibrationFilesystemError('file_too_large');
    }
    return body;
  } catch (error) {
    if (error instanceof MediaCalibrationFilesystemError) throw error;
    throw new MediaCalibrationFilesystemError('invalid_file');
  } finally {
    await closeQuietly(handle);
  }
};

const readManifest = async (
  root: string,
  manifestPath: string,
): Promise<MediaCalibrationManifest> => {
  if (!safeRelativePath(manifestPath, /\.json$/iu)) {
    throw new MediaCalibrationFilesystemError('invalid_path');
  }
  const body = await readBoundedRegularFile(
    root,
    manifestPath,
    MEDIA_CALIBRATION_MAX_MANIFEST_BYTES,
  );
  let decoded: unknown;
  try {
    decoded = JSON.parse(body.toString('utf8'));
  } catch {
    throw new MediaCalibrationFilesystemError('invalid_manifest');
  }
  const parsed = mediaCalibrationManifestSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new MediaCalibrationFilesystemError('invalid_manifest');
  }
  return parsed.data;
};

const canonicalCorpusRoot = async (rootInput: string): Promise<string> => {
  if (!rootInput.trim()) {
    throw new MediaCalibrationFilesystemError('invalid_root');
  }
  let root: string;
  try {
    root = await realpath(rootInput);
    const metadata = await stat(root);
    if (!metadata.isDirectory()) {
      throw new MediaCalibrationFilesystemError('invalid_root');
    }
  } catch (error) {
    if (error instanceof MediaCalibrationFilesystemError) throw error;
    throw new MediaCalibrationFilesystemError('invalid_root');
  }
  return root;
};

export const loadMediaCalibrationCorpus = async (input: {
  corpusRoot: string;
  manifestPath: string;
  validator?: SocialMediaImageValidator;
}): Promise<MediaCalibrationCorpus> => {
  const root = await canonicalCorpusRoot(input.corpusRoot);
  const manifest = await readManifest(root, input.manifestPath);
  const validator = input.validator ?? new SocialMediaImageValidator();

  return {
    manifest,
    readImage: async ({ imagePath, assetType }) => {
      if (!safeRelativePath(imagePath, /\.jpe?g$/iu)) {
        throw new MediaCalibrationFilesystemError('invalid_path');
      }
      const maximumBytes = Math.min(
        AMAZON_REKOGNITION_OCR_MAX_IMAGE_BYTES,
        SOCIAL_MEDIA_UPLOAD_LIMITS[assetType].maxBytes,
      );
      const body = await readBoundedRegularFile(
        root,
        imagePath,
        maximumBytes,
      );
      try {
        const validated = await validator.validate({
          assetType,
          declaredMediaType: 'image/jpeg',
          declaredByteSize: body.length,
          body,
        });
        if (validated.mediaType !== 'image/jpeg') {
          throw new MediaCalibrationFilesystemError('invalid_image');
        }
        return {
          image: body,
          mimeType: 'image/jpeg',
          width: validated.width,
          height: validated.height,
        };
      } catch (error) {
        if (error instanceof MediaCalibrationFilesystemError) throw error;
        throw new MediaCalibrationFilesystemError('invalid_image');
      }
    },
  };
};
