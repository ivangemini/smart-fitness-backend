import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';

import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  type MediaClassifierProvider,
  type MediaOcrProvider,
} from '../modules/media-moderation/index.js';
import { runMediaModerationCalibration } from './media-moderation-calibration.js';

const roots: string[] = [];

const createRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'media-calibration-cli-'));
  roots.push(root);
  return root;
};

const env = (): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
  AUTH_ACCESS_TOKEN_SECRET: 'test-access-token-secret-at-least-32-characters',
  AUTH_REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-at-least-32-characters',
});

const classifier: MediaClassifierProvider = {
  classifyImage: async () => ({
    status: 'completed',
    provider: 'synthetic_classifier',
    model: 'test',
    latencyMs: 1,
    output: {
      schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
      parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
      policyVersion: MEDIA_MODERATION_POLICY_VERSION,
      categories: [],
      fitnessContexts: [],
      riskContexts: [],
    },
  }),
};

const ocr: MediaOcrProvider = {
  extractText: async () => ({
    status: 'completed',
    provider: 'synthetic_ocr',
    model: 'test',
    latencyMs: 1,
    output: {
      schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
      parserVersion: MEDIA_OCR_PARSER_VERSION,
      text: 'synthetic private text',
    },
  }),
};

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe('media moderation calibration CLI composition', () => {
  it('validates local files and writes aggregate private reports', async () => {
    const root = await createRoot();
    const output = await createRoot();
    await mkdir(join(root, 'images'));
    const image = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 3,
        background: { r: 1, g: 2, b: 3 },
      },
    })
      .jpeg()
      .toBuffer();
    await writeFile(join(root, 'images/case.jpg'), image);
    await writeFile(
      join(root, 'manifest.json'),
      JSON.stringify({
        schemaVersion: 1,
        cases: [
          {
            caseId: 'private-case-id',
            category: 'ordinary_gym_photo',
            assetType: 'avatar',
            imagePath: 'images/case.jpg',
            expectedDecision: 'allow',
          },
        ],
      }),
    );
    const jsonOutput = join(output, 'report.json');
    const csvOutput = join(output, 'report.csv');

    const result = await runMediaModerationCalibration(
      [
        '--corpus-root',
        root,
        '--manifest',
        'manifest.json',
        '--json-output',
        jsonOutput,
        '--csv-output',
        csvOutput,
      ],
      env(),
      {
        createRuntime: (config) => ({ config, classifier, ocr }),
      },
    );

    expect(result).toMatchObject({
      exitCode: 0,
      result: {
        outcome: 'completed',
        caseCount: 1,
        processedCount: 1,
        undeterminedCount: 0,
        mismatchedCount: 0,
      },
    });
    const json = await readFile(jsonOutput, 'utf8');
    const csv = await readFile(csvOutput, 'utf8');
    for (const sensitive of [
      'private-case-id',
      'images/case.jpg',
      'synthetic private text',
      root,
    ]) {
      expect(json).not.toContain(sensitive);
      expect(csv).not.toContain(sensitive);
    }
  });

  it('fails closed for invalid environment and absent providers', async () => {
    await expect(
      runMediaModerationCalibration([], {}, {}),
    ).resolves.toMatchObject({
      exitCode: 3,
      result: { outcome: 'unavailable' },
    });
    await expect(
      runMediaModerationCalibration(
        [
          '--corpus-root',
          '/private',
          '--manifest',
          'manifest.json',
          '--json-output',
          '/private/report.json',
        ],
        env(),
        { createRuntime: (config) => ({ config }) },
      ),
    ).resolves.toMatchObject({
      exitCode: 3,
      result: { outcome: 'unavailable' },
    });
  });
});
