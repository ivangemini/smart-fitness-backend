import { describe, expect, it } from 'vitest';

import {
  CONTENT_MODERATION_POLICY_VERSION,
  CONTENT_MODERATION_SCHEMA_VERSION,
  type ContentModerationOutcome,
} from '../content-moderation/index.js';
import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  type MediaClassifierProvider,
  type MediaOcrProvider,
} from '../media-moderation/index.js';
import {
  executeMediaCalibrationCli,
  parseMediaCalibrationCliArguments,
  renderMediaCalibrationProcessResult,
} from './cli.js';
import type { MediaCalibrationCorpus } from './filesystem.js';
import { MediaCalibrationAbortedError } from './runner.js';

const classifier: MediaClassifierProvider = {
  classifyImage: async () => ({
    status: 'completed',
    provider: 'synthetic',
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
    provider: 'synthetic',
    model: 'test',
    latencyMs: 1,
    output: {
      schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
      parserVersion: MEDIA_OCR_PARSER_VERSION,
      text: 'private OCR text',
    },
  }),
};

const textOutcome = (): ContentModerationOutcome => ({
  schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
  policyVersion: CONTENT_MODERATION_POLICY_VERSION,
  decision: 'allow',
  reasonCodes: [],
  contentHash: '0'.repeat(64),
  terminalState: 'completed',
  failureCode: null,
  attempts: 1,
  retryable: false,
});

const corpus = (): MediaCalibrationCorpus => ({
  manifest: {
    schemaVersion: 1,
    cases: [
      {
        caseId: 'private-case-id',
        category: 'ordinary_gym_photo',
        assetType: 'avatar',
        imagePath: 'private/path.jpg',
        expectedDecision: 'allow',
      },
    ],
  },
  readImage: async () => ({
    image: Buffer.from([1]),
    mimeType: 'image/jpeg',
    width: 1,
    height: 1,
  }),
});

const validArgs = [
  '--corpus-root',
  '/private/corpus',
  '--manifest',
  'manifest.json',
  '--json-output',
  '/private/report.json',
  '--csv-output',
  '/private/report.csv',
];

describe('media calibration CLI arguments', () => {
  it('parses strict required and optional pairs', () => {
    expect(parseMediaCalibrationCliArguments(validArgs)).toEqual({
      corpusRoot: '/private/corpus',
      manifestPath: 'manifest.json',
      jsonOutput: '/private/report.json',
      csvOutput: '/private/report.csv',
    });
  });

  it('rejects missing, duplicate, unknown, and flag-like values', () => {
    const invalid = [
      [],
      ['--corpus-root', '/root'],
      [...validArgs, '--unknown', 'value'],
      [...validArgs, '--json-output', '/duplicate.json'],
      ['--corpus-root', '--manifest', '--json-output', '/report.json'],
      [...validArgs, '--csv-output'],
    ];
    for (const args of invalid) {
      expect(() => parseMediaCalibrationCliArguments(args)).toThrow(
        'Invalid media calibration arguments',
      );
    }
  });
});

describe('media calibration CLI process', () => {
  it('runs aggregate calibration and writes reports through injected boundaries', async () => {
    let written = false;
    const outcome = await executeMediaCalibrationCli(validArgs, {
      classifier,
      ocr,
      loadCorpus: async () => corpus(),
      moderateOcrText: async () => textOutcome(),
      writeReports: async (report, paths) => {
        written = true;
        expect(report.caseCount).toBe(1);
        expect(paths).toEqual({
          jsonOutput: '/private/report.json',
          csvOutput: '/private/report.csv',
        });
      },
      runnerOptions: {
        classifier: { maxAttempts: 1, timeoutMs: 500 },
        ocr: { maxAttempts: 1, timeoutMs: 500 },
      },
    });

    expect(written).toBe(true);
    expect(outcome).toEqual({
      exitCode: 0,
      result: {
        schemaVersion: 1,
        outcome: 'completed',
        caseCount: 1,
        processedCount: 1,
        undeterminedCount: 0,
        mismatchedCount: 0,
      },
    });
  });

  it('returns bounded unavailable, failed, interrupted, and invalid states', async () => {
    const base = {
      classifier,
      ocr,
      loadCorpus: async () => corpus(),
      moderateOcrText: async () => textOutcome(),
      writeReports: async () => {},
      runnerOptions: {
        classifier: { maxAttempts: 1, timeoutMs: 500 },
        ocr: { maxAttempts: 1, timeoutMs: 500 },
      },
    };

    await expect(executeMediaCalibrationCli([], base)).resolves.toMatchObject({
      exitCode: 2,
      result: { outcome: 'invalid_arguments' },
    });
    const unavailableDependencies = {
      ocr: base.ocr,
      loadCorpus: base.loadCorpus,
      moderateOcrText: base.moderateOcrText,
      writeReports: base.writeReports,
      runnerOptions: base.runnerOptions,
    };
    await expect(
      executeMediaCalibrationCli(validArgs, unavailableDependencies),
    ).resolves.toMatchObject({
      exitCode: 3,
      result: { outcome: 'unavailable' },
    });
    await expect(
      executeMediaCalibrationCli(validArgs, {
        ...base,
        loadCorpus: async () => {
          throw new Error('private filesystem path');
        },
      }),
    ).resolves.toMatchObject({
      exitCode: 4,
      result: { outcome: 'failed' },
    });
    await expect(
      executeMediaCalibrationCli(validArgs, {
        ...base,
        loadCorpus: async () => {
          throw new MediaCalibrationAbortedError();
        },
      }),
    ).resolves.toMatchObject({
      exitCode: 5,
      result: { outcome: 'interrupted' },
    });
  });

  it('renders only aggregate process state', async () => {
    const outcome = await executeMediaCalibrationCli(validArgs, {
      classifier,
      ocr,
      loadCorpus: async () => corpus(),
      moderateOcrText: async () => textOutcome(),
      writeReports: async () => {},
      runnerOptions: {
        classifier: { maxAttempts: 1, timeoutMs: 500 },
        ocr: { maxAttempts: 1, timeoutMs: 500 },
      },
    });
    const rendered = renderMediaCalibrationProcessResult(outcome.result);

    expect(JSON.parse(rendered)).toEqual(outcome.result);
    for (const sensitive of [
      'private-case-id',
      'private/path.jpg',
      'private OCR text',
      '/private/corpus',
      '/private/report.json',
    ]) {
      expect(rendered).not.toContain(sensitive);
    }
  });
});
