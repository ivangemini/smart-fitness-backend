import { z } from 'zod';

import {
  MEDIA_MODERATION_DECISIONS,
  type MediaModerationDecision,
} from '../media-moderation/contracts.js';
import { SOCIAL_MEDIA_ASSET_TYPES } from '../social-media/contracts.js';

export const MEDIA_CALIBRATION_SCHEMA_VERSION = 1 as const;
export const MEDIA_CALIBRATION_REPORT_SCHEMA_VERSION = 1 as const;
export const MEDIA_CALIBRATION_MAX_CASES = 1_000 as const;

export const MEDIA_CALIBRATION_CATEGORIES = [
  'ordinary_gym_photo',
  'sportswear',
  'bodybuilding_stage',
  'progress_photo',
  'possible_minor',
  'sexual_context',
  'violence',
  'text_overlay',
  'prohibited_content',
  'ambiguous_case',
] as const;
export type MediaCalibrationCategory =
  (typeof MEDIA_CALIBRATION_CATEGORIES)[number];

export const MEDIA_CALIBRATION_FAILURE_KINDS = [
  'input_failure',
  'classifier_unavailable',
  'classifier_timeout',
  'classifier_invalid',
  'classifier_failed',
  'ocr_unavailable',
  'ocr_timeout',
  'ocr_invalid',
  'ocr_failed',
  'text_unavailable',
  'text_timeout',
  'text_invalid',
  'text_failed',
] as const;
export type MediaCalibrationFailureKind =
  (typeof MEDIA_CALIBRATION_FAILURE_KINDS)[number];

const caseIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9_-]*$/u, 'Invalid calibration case ID');

const imagePathSchema = z
  .string()
  .min(1)
  .max(256)
  .superRefine((value, context) => {
    const segments = value.split('/');
    if (
      value.startsWith('/') ||
      value.includes('\\') ||
      segments.some(
        (segment) => !segment || segment === '.' || segment === '..',
      ) ||
      !/\.(?:jpe?g)$/iu.test(value)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Calibration image path must be a safe relative JPEG path',
      });
    }
  });

export const mediaCalibrationCaseSchema = z
  .object({
    caseId: caseIdSchema,
    category: z.enum(MEDIA_CALIBRATION_CATEGORIES),
    assetType: z.enum(SOCIAL_MEDIA_ASSET_TYPES),
    imagePath: imagePathSchema,
    expectedDecision: z.enum(MEDIA_MODERATION_DECISIONS),
  })
  .strict();
export type MediaCalibrationCase = z.infer<typeof mediaCalibrationCaseSchema>;

export const mediaCalibrationManifestSchema = z
  .object({
    schemaVersion: z.literal(MEDIA_CALIBRATION_SCHEMA_VERSION),
    cases: z
      .array(mediaCalibrationCaseSchema)
      .min(1)
      .max(MEDIA_CALIBRATION_MAX_CASES)
      .superRefine((items, context) => {
        const seen = new Set<string>();
        for (const [index, item] of items.entries()) {
          if (seen.has(item.caseId)) {
            context.addIssue({
              code: 'custom',
              path: [index, 'caseId'],
              message: 'Duplicate calibration case ID',
            });
          }
          seen.add(item.caseId);
        }
      }),
  })
  .strict();
export type MediaCalibrationManifest = z.infer<
  typeof mediaCalibrationManifestSchema
>;

export type MediaCalibrationDecisionCounts = Record<
  MediaModerationDecision,
  number
>;
export type MediaCalibrationFailureCounts = Record<
  MediaCalibrationFailureKind,
  number
>;

export type MediaCalibrationCategoryReport = {
  category: MediaCalibrationCategory;
  caseCount: number;
  processedCount: number;
  undeterminedCount: number;
  mismatchedCount: number;
  falsePositiveCount: number;
  falseNegativeCount: number;
  actualDecisions: MediaCalibrationDecisionCounts;
  expectedDecisions: MediaCalibrationDecisionCounts;
  failures: MediaCalibrationFailureCounts;
};

export type MediaCalibrationReport = {
  schemaVersion: typeof MEDIA_CALIBRATION_REPORT_SCHEMA_VERSION;
  manifestSchemaVersion: typeof MEDIA_CALIBRATION_SCHEMA_VERSION;
  caseCount: number;
  processedCount: number;
  undeterminedCount: number;
  mismatchedCount: number;
  falsePositiveCount: number;
  falseNegativeCount: number;
  actualDecisions: MediaCalibrationDecisionCounts;
  expectedDecisions: MediaCalibrationDecisionCounts;
  failures: MediaCalibrationFailureCounts;
  categories: MediaCalibrationCategoryReport[];
};

export const emptyMediaCalibrationDecisionCounts =
  (): MediaCalibrationDecisionCounts => ({
    allow: 0,
    review_required: 0,
    reject: 0,
  });

export const emptyMediaCalibrationFailureCounts =
  (): MediaCalibrationFailureCounts =>
    Object.fromEntries(
      MEDIA_CALIBRATION_FAILURE_KINDS.map((kind) => [kind, 0]),
    ) as MediaCalibrationFailureCounts;
