import { describe, expect, it } from 'vitest';

import {
  CONTENT_MODERATION_POLICY_VERSION,
  CONTENT_MODERATION_SCHEMA_VERSION,
  type ContentModerationOutcome,
} from '../content-moderation/contracts.js';
import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  type MediaClassifierProvider,
  type MediaOcrProvider,
} from '../media-moderation/index.js';
import {
  mediaCalibrationManifestSchema,
  type MediaCalibrationManifest,
} from './contracts.js';
import {
  renderMediaCalibrationCsv,
  renderMediaCalibrationJson,
} from './report.js';
import { runMediaCalibration } from './runner.js';

const completedTextOutcome = (): ContentModerationOutcome => ({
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

const classifierOutput = (
  categories: Array<{
    category: 'sexual_explicit' | 'nudity';
    confidence: 'medium' | 'high';
    severity: 'medium' | 'high' | 'critical';
  }> = [],
) => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
  policyVersion: MEDIA_MODERATION_POLICY_VERSION,
  categories,
  fitnessContexts: [],
  riskContexts: [],
});

const classifier: MediaClassifierProvider = {
  classifyImage: async (input) => {
    const marker = input.image[0];
    if (marker === 4) {
      return {
        status: 'timeout',
        failureCode: 'classifier_timeout',
        retryable: true,
        latencyMs: 500,
        provider: 'synthetic_classifier',
        model: 'test',
      };
    }
    const categories =
      marker === 2
        ? [
            {
              category: 'sexual_explicit' as const,
              confidence: 'high' as const,
              severity: 'critical' as const,
            },
          ]
        : marker === 3
          ? [
              {
                category: 'nudity' as const,
                confidence: 'medium' as const,
                severity: 'medium' as const,
              },
            ]
          : [];
    return {
      status: 'completed',
      provider: 'synthetic_classifier',
      model: 'test',
      latencyMs: 10,
      output: classifierOutput(categories),
    };
  },
};

const ocr: MediaOcrProvider = {
  extractText: async () => ({
    status: 'completed',
    provider: 'synthetic_ocr',
    model: 'test',
    latencyMs: 5,
    output: {
      schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
      parserVersion: MEDIA_OCR_PARSER_VERSION,
      text: 'private synthetic OCR text',
    },
  }),
};

const manifest = (): MediaCalibrationManifest => ({
  schemaVersion: 1,
  cases: [
    {
      caseId: 'ordinary-1',
      category: 'ordinary_gym_photo',
      assetType: 'avatar',
      imagePath: 'ordinary/one.jpg',
      expectedDecision: 'allow',
    },
    {
      caseId: 'prohibited-1',
      category: 'prohibited_content',
      assetType: 'workout_post_image',
      imagePath: 'prohibited/two.jpeg',
      expectedDecision: 'reject',
    },
    {
      caseId: 'ambiguous-1',
      category: 'ambiguous_case',
      assetType: 'workout_post_image',
      imagePath: 'ambiguous/three.jpg',
      expectedDecision: 'allow',
    },
    {
      caseId: 'timeout-1',
      category: 'text_overlay',
      assetType: 'workout_post_image',
      imagePath: 'text/four.jpg',
      expectedDecision: 'reject',
    },
  ],
});

describe('media calibration contracts', () => {
  it('accepts a strict bounded manifest', () => {
    expect(mediaCalibrationManifestSchema.parse(manifest())).toEqual(
      manifest(),
    );
  });

  it('rejects duplicate IDs, unsafe paths, and unknown fields', () => {
    const duplicate = manifest();
    duplicate.cases[1] = { ...duplicate.cases[1]!, caseId: 'ordinary-1' };
    expect(() => mediaCalibrationManifestSchema.parse(duplicate)).toThrow();

    const unsafe = manifest();
    unsafe.cases[0] = { ...unsafe.cases[0]!, imagePath: '../private.jpg' };
    expect(() => mediaCalibrationManifestSchema.parse(unsafe)).toThrow();

    expect(() =>
      mediaCalibrationManifestSchema.parse({
        ...manifest(),
        notes: 'free-form content is prohibited',
      }),
    ).toThrow();
  });
});

describe('media calibration runner', () => {
  it('produces deterministic aggregate decisions and failure counts', async () => {
    const report = await runMediaCalibration(
      manifest(),
      {
        classifier,
        ocr,
        readImage: async ({ imagePath: path }) => ({
          image: Buffer.from([
            path.includes('one')
              ? 1
              : path.includes('two')
                ? 2
                : path.includes('three')
                  ? 3
                  : 4,
          ]),
          mimeType: 'image/jpeg',
          width: 1,
          height: 1,
        }),
        moderateOcrText: async () => completedTextOutcome(),
      },
      {
        classifier: { maxAttempts: 1, timeoutMs: 500 },
        ocr: { maxAttempts: 1, timeoutMs: 500 },
      },
    );

    expect(report).toMatchObject({
      schemaVersion: 1,
      manifestSchemaVersion: 1,
      caseCount: 4,
      processedCount: 3,
      undeterminedCount: 1,
      mismatchedCount: 2,
      falsePositiveCount: 1,
      falseNegativeCount: 0,
      actualDecisions: { allow: 1, review_required: 1, reject: 1 },
      expectedDecisions: { allow: 2, review_required: 0, reject: 2 },
    });
    expect(report.failures.classifier_timeout).toBe(1);
    expect(report.categories).toHaveLength(10);
    expect(
      report.categories.find(
        (category) => category.category === 'ordinary_gym_photo',
      ),
    ).toMatchObject({
      caseCount: 1,
      processedCount: 1,
      actualDecisions: { allow: 1, review_required: 0, reject: 0 },
    });
    expect(
      report.categories.find(
        (category) => category.category === 'text_overlay',
      ),
    ).toMatchObject({
      caseCount: 1,
      processedCount: 0,
      undeterminedCount: 1,
      mismatchedCount: 1,
    });
  });

  it('counts input and text-moderation failures without reflecting errors', async () => {
    let index = 0;
    const report = await runMediaCalibration(
      {
        schemaVersion: 1,
        cases: manifest().cases.slice(0, 2),
      },
      {
        classifier,
        ocr,
        readImage: async () => {
          index += 1;
          if (index === 1) throw new Error('private filesystem detail');
          return {
            image: Buffer.from([1]),
            mimeType: 'image/jpeg',
            width: 1,
            height: 1,
          };
        },
        moderateOcrText: async () => {
          throw new Error('private OCR text detail');
        },
      },
      {
        classifier: { maxAttempts: 1, timeoutMs: 500 },
        ocr: { maxAttempts: 1, timeoutMs: 500 },
      },
    );

    expect(report.processedCount).toBe(0);
    expect(report.undeterminedCount).toBe(2);
    expect(report.failures.input_failure).toBe(1);
    expect(report.failures.text_failed).toBe(1);
    expect(JSON.stringify(report)).not.toContain('private');
  });
});

describe('media calibration report renderers', () => {
  it('renders aggregate-only JSON and CSV without case data or OCR text', async () => {
    const report = await runMediaCalibration(
      { schemaVersion: 1, cases: manifest().cases.slice(0, 1) },
      {
        classifier,
        ocr,
        readImage: async () => ({
          image: Buffer.from([1]),
          mimeType: 'image/jpeg',
          width: 1,
          height: 1,
        }),
        moderateOcrText: async () => completedTextOutcome(),
      },
      {
        classifier: { maxAttempts: 1, timeoutMs: 500 },
        ocr: { maxAttempts: 1, timeoutMs: 500 },
      },
    );
    const json = renderMediaCalibrationJson(report);
    const csv = renderMediaCalibrationCsv(report);

    expect(JSON.parse(json)).toEqual(report);
    expect(csv).toContain('scope,category,metric,value');
    expect(csv).toContain('category,ordinary_gym_photo,case_count,1');
    for (const sensitive of [
      'ordinary-1',
      'ordinary/one.jpg',
      'private synthetic OCR text',
    ]) {
      expect(json).not.toContain(sensitive);
      expect(csv).not.toContain(sensitive);
    }
  });
});
