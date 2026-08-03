import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';

import {
  MEDIA_CALIBRATION_MAX_MANIFEST_BYTES,
  MediaCalibrationFilesystemError,
  loadMediaCalibrationCorpus,
} from './filesystem.js';

const roots: string[] = [];

const createRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'media-calibration-'));
  roots.push(root);
  return root;
};

const jpeg = async (): Promise<Buffer> =>
  sharp({
    create: {
      width: 2,
      height: 3,
      channels: 3,
      background: { r: 10, g: 20, b: 30 },
    },
  })
    .jpeg()
    .toBuffer();

const writeManifest = async (
  root: string,
  imagePath = 'images/case.jpg',
): Promise<void> => {
  await writeFile(
    join(root, 'manifest.json'),
    JSON.stringify({
      schemaVersion: 1,
      cases: [
        {
          caseId: 'case-1',
          category: 'ordinary_gym_photo',
          assetType: 'avatar',
          imagePath,
          expectedDecision: 'allow',
        },
      ],
    }),
  );
};

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe('media calibration corpus filesystem', () => {
  it('loads a strict manifest and validates JPEG bytes inside the root', async () => {
    const root = await createRoot();
    await mkdir(join(root, 'images'));
    await writeFile(join(root, 'images/case.jpg'), await jpeg());
    await writeManifest(root);

    const corpus = await loadMediaCalibrationCorpus({
      corpusRoot: root,
      manifestPath: 'manifest.json',
    });
    const image = await corpus.readImage({
      imagePath: corpus.manifest.cases[0]!.imagePath,
      assetType: corpus.manifest.cases[0]!.assetType,
    });

    expect(corpus.manifest.cases).toHaveLength(1);
    expect(image).toMatchObject({
      mimeType: 'image/jpeg',
      width: 2,
      height: 3,
    });
    expect(image.image.length).toBeGreaterThan(0);
  });

  it('rejects traversal, absolute paths, and symlink files', async () => {
    const root = await createRoot();
    const outside = await createRoot();
    await mkdir(join(root, 'images'));
    await writeFile(join(outside, 'outside.jpg'), await jpeg());
    await symlink(join(outside, 'outside.jpg'), join(root, 'images/link.jpg'));
    await writeManifest(root, 'images/link.jpg');

    const corpus = await loadMediaCalibrationCorpus({
      corpusRoot: root,
      manifestPath: 'manifest.json',
    });
    await expect(
      corpus.readImage({ imagePath: 'images/link.jpg', assetType: 'avatar' }),
    ).rejects.toEqual(new MediaCalibrationFilesystemError('invalid_path'));
    await expect(
      loadMediaCalibrationCorpus({
        corpusRoot: root,
        manifestPath: '../manifest.json',
      }),
    ).rejects.toEqual(new MediaCalibrationFilesystemError('invalid_path'));
    await expect(
      loadMediaCalibrationCorpus({
        corpusRoot: root,
        manifestPath: join(root, 'manifest.json'),
      }),
    ).rejects.toEqual(new MediaCalibrationFilesystemError('invalid_path'));
  });

  it('rejects malformed and oversized manifests', async () => {
    const root = await createRoot();
    await writeFile(join(root, 'manifest.json'), '{not-json');
    await expect(
      loadMediaCalibrationCorpus({
        corpusRoot: root,
        manifestPath: 'manifest.json',
      }),
    ).rejects.toEqual(new MediaCalibrationFilesystemError('invalid_manifest'));

    await writeFile(
      join(root, 'manifest.json'),
      Buffer.alloc(MEDIA_CALIBRATION_MAX_MANIFEST_BYTES + 1, 32),
    );
    await expect(
      loadMediaCalibrationCorpus({
        corpusRoot: root,
        manifestPath: 'manifest.json',
      }),
    ).rejects.toEqual(new MediaCalibrationFilesystemError('file_too_large'));
  });

  it('rejects non-JPEG and malformed image bytes', async () => {
    const root = await createRoot();
    await mkdir(join(root, 'images'));
    await writeFile(join(root, 'images/case.jpg'), Buffer.from('not-a-jpeg'));
    await writeManifest(root);
    const corpus = await loadMediaCalibrationCorpus({
      corpusRoot: root,
      manifestPath: 'manifest.json',
    });

    await expect(
      corpus.readImage({ imagePath: 'images/case.jpg', assetType: 'avatar' }),
    ).rejects.toEqual(new MediaCalibrationFilesystemError('invalid_image'));
    await expect(
      corpus.readImage({ imagePath: 'images/case.png', assetType: 'avatar' }),
    ).rejects.toEqual(new MediaCalibrationFilesystemError('invalid_path'));
  });

  it('uses constant non-reflective filesystem errors', async () => {
    const root = await createRoot();
    const sensitive = 'private-user-image-name.jpg';
    try {
      await loadMediaCalibrationCorpus({
        corpusRoot: root,
        manifestPath: sensitive,
      });
      throw new Error('Expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(MediaCalibrationFilesystemError);
      expect(String(error)).not.toContain(sensitive);
      expect(String(error)).not.toContain(root);
    }
  });
});
