import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  MEDIA_CALIBRATION_REPORT_SCHEMA_VERSION,
  emptyMediaCalibrationDecisionCounts,
  emptyMediaCalibrationFailureCounts,
  type MediaCalibrationReport,
} from './contracts.js';
import {
  MediaCalibrationOutputError,
  writeMediaCalibrationReports,
} from './output.js';

const roots: string[] = [];

const createRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'media-calibration-output-'));
  roots.push(root);
  return root;
};

const report = (): MediaCalibrationReport => ({
  schemaVersion: MEDIA_CALIBRATION_REPORT_SCHEMA_VERSION,
  manifestSchemaVersion: 1,
  caseCount: 1,
  processedCount: 1,
  undeterminedCount: 0,
  mismatchedCount: 0,
  falsePositiveCount: 0,
  falseNegativeCount: 0,
  actualDecisions: { allow: 1, review_required: 0, reject: 0 },
  expectedDecisions: { allow: 1, review_required: 0, reject: 0 },
  failures: emptyMediaCalibrationFailureCounts(),
  categories: [
    {
      category: 'ordinary_gym_photo',
      caseCount: 1,
      processedCount: 1,
      undeterminedCount: 0,
      mismatchedCount: 0,
      falsePositiveCount: 0,
      falseNegativeCount: 0,
      actualDecisions: { allow: 1, review_required: 0, reject: 0 },
      expectedDecisions: { allow: 1, review_required: 0, reject: 0 },
      failures: emptyMediaCalibrationFailureCounts(),
    },
    ...[
      'sportswear',
      'bodybuilding_stage',
      'progress_photo',
      'possible_minor',
      'sexual_context',
      'violence',
      'text_overlay',
      'prohibited_content',
      'ambiguous_case',
    ].map((category) => ({
      category:
        category as MediaCalibrationReport['categories'][number]['category'],
      caseCount: 0,
      processedCount: 0,
      undeterminedCount: 0,
      mismatchedCount: 0,
      falsePositiveCount: 0,
      falseNegativeCount: 0,
      actualDecisions: emptyMediaCalibrationDecisionCounts(),
      expectedDecisions: emptyMediaCalibrationDecisionCounts(),
      failures: emptyMediaCalibrationFailureCounts(),
    })),
  ],
});

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe('media calibration report output', () => {
  it('writes exclusive private JSON and CSV files', async () => {
    const root = await createRoot();
    const jsonOutput = join(root, 'report.json');
    const csvOutput = join(root, 'report.csv');

    await writeMediaCalibrationReports(report(), { jsonOutput, csvOutput });

    expect(JSON.parse(await readFile(jsonOutput, 'utf8'))).toEqual(report());
    expect(await readFile(csvOutput, 'utf8')).toContain(
      'scope,category,metric,value',
    );
    expect((await stat(jsonOutput)).mode & 0o777).toBe(0o600);
    expect((await stat(csvOutput)).mode & 0o777).toBe(0o600);
  });

  it('refuses overwrite and removes partial output on secondary failure', async () => {
    const root = await createRoot();
    const jsonOutput = join(root, 'report.json');
    const csvOutput = join(root, 'report.csv');
    await writeFile(csvOutput, 'existing');

    await expect(
      writeMediaCalibrationReports(report(), { jsonOutput, csvOutput }),
    ).rejects.toEqual(new MediaCalibrationOutputError('output_exists'));
    await expect(readFile(jsonOutput, 'utf8')).rejects.toThrow();
    expect(await readFile(csvOutput, 'utf8')).toBe('existing');
  });

  it('rejects identical and missing-parent output paths', async () => {
    const root = await createRoot();
    const same = join(root, 'same.json');
    await expect(
      writeMediaCalibrationReports(report(), {
        jsonOutput: same,
        csvOutput: same,
      }),
    ).rejects.toEqual(new MediaCalibrationOutputError('invalid_output'));

    await expect(
      writeMediaCalibrationReports(report(), {
        jsonOutput: join(root, 'missing', 'report.json'),
      }),
    ).rejects.toEqual(new MediaCalibrationOutputError('invalid_output'));
  });

  it('uses constant output errors without reflecting paths', async () => {
    const root = await createRoot();
    const sensitive = join(root, 'private-user-report.json');
    await writeFile(sensitive, 'existing');
    try {
      await writeMediaCalibrationReports(report(), { jsonOutput: sensitive });
      throw new Error('Expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(MediaCalibrationOutputError);
      expect(String(error)).not.toContain(sensitive);
      expect(String(error)).not.toContain(root);
    }
  });
});
