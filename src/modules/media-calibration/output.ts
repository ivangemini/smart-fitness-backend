import { chmod, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import type { MediaCalibrationReport } from './contracts.js';
import {
  renderMediaCalibrationCsv,
  renderMediaCalibrationJson,
} from './report.js';

export const MEDIA_CALIBRATION_OUTPUT_ERROR_CODES = [
  'invalid_output',
  'output_exists',
  'output_failed',
] as const;
export type MediaCalibrationOutputErrorCode =
  (typeof MEDIA_CALIBRATION_OUTPUT_ERROR_CODES)[number];

export class MediaCalibrationOutputError extends Error {
  constructor(readonly code: MediaCalibrationOutputErrorCode) {
    super('Media calibration report output failed');
    this.name = 'MediaCalibrationOutputError';
  }
}

const removeQuietly = async (path: string | undefined): Promise<void> => {
  if (!path) return;
  try {
    await unlink(path);
  } catch {
    // Partial-output cleanup is best effort and never reflects paths.
  }
};

const canonicalOutputPath = async (value: string): Promise<string> => {
  if (!value.trim()) throw new MediaCalibrationOutputError('invalid_output');
  const target = resolve(value);
  try {
    await mkdir(dirname(target), { recursive: false });
  } catch {
    // Existing parent is expected. Missing parents remain invalid below.
  }
  let parent: string;
  try {
    parent = await realpath(dirname(target));
  } catch {
    throw new MediaCalibrationOutputError('invalid_output');
  }
  return resolve(parent, target.slice(dirname(target).length + 1));
};

const writePrivateExclusive = async (
  path: string,
  content: string,
): Promise<void> => {
  let handle;
  try {
    handle = await open(path, 'wx', 0o600);
    await chmod(path, 0o600);
    await handle.writeFile(content, { encoding: 'utf8' });
    await handle.sync();
  } catch (error) {
    await removeQuietly(path);
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : '';
    throw new MediaCalibrationOutputError(
      code === 'EEXIST' ? 'output_exists' : 'output_failed',
    );
  } finally {
    try {
      await handle?.close();
    } catch {
      // Closing failures are covered by the generic output result.
    }
  }
};

export type MediaCalibrationOutputPaths = {
  jsonOutput: string;
  csvOutput?: string;
};

export const writeMediaCalibrationReports = async (
  report: MediaCalibrationReport,
  paths: MediaCalibrationOutputPaths,
): Promise<void> => {
  const jsonPath = await canonicalOutputPath(paths.jsonOutput);
  const csvPath = paths.csvOutput
    ? await canonicalOutputPath(paths.csvOutput)
    : undefined;
  if (csvPath && csvPath === jsonPath) {
    throw new MediaCalibrationOutputError('invalid_output');
  }

  let jsonWritten = false;
  let csvWritten = false;
  try {
    await writePrivateExclusive(jsonPath, renderMediaCalibrationJson(report));
    jsonWritten = true;
    if (csvPath) {
      await writePrivateExclusive(csvPath, renderMediaCalibrationCsv(report));
      csvWritten = true;
    }
  } catch (error) {
    if (jsonWritten) await removeQuietly(jsonPath);
    if (csvWritten) await removeQuietly(csvPath);
    if (error instanceof MediaCalibrationOutputError) throw error;
    throw new MediaCalibrationOutputError('output_failed');
  }
};
