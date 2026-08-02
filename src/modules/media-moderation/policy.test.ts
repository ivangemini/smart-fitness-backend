import { describe, expect, it } from 'vitest';

import type { ContentModerationOutcome } from '../content-moderation/contracts.js';
import {
  mediaClassifierOutputSchema,
  type MediaClassifierOutput,
  type MediaModerationCategorySignal,
} from './contracts.js';
import { decideMediaModeration } from './policy.js';

const ocrOutcome = (
  decision: ContentModerationOutcome['decision'] = 'allow',
  terminalState: ContentModerationOutcome['terminalState'] = 'completed',
): ContentModerationOutcome => ({
  schemaVersion: 1,
  policyVersion: 'social-text-v1',
  decision,
  reasonCodes: [],
  contentHash: 'a'.repeat(64),
  terminalState,
  failureCode: terminalState === 'completed' ? null : 'provider_unavailable',
  attempts: 1,
  retryable: terminalState !== 'completed',
});

const signal = (
  category: MediaModerationCategorySignal['category'],
  confidence: MediaModerationCategorySignal['confidence'] = 'medium',
  severity: MediaModerationCategorySignal['severity'] = 'medium',
): MediaModerationCategorySignal => ({ category, confidence, severity });

const classifier = (
  overrides: Partial<MediaClassifierOutput> = {},
): MediaClassifierOutput => ({
  schemaVersion: 1,
  parserVersion: 1,
  policyVersion: 'social-image-v1',
  categories: [],
  fitnessContexts: [],
  riskContexts: [],
  ...overrides,
});

describe('deterministic media moderation policy', () => {
  it.each([
    'adult_gym_photo',
    'sportswear',
    'fitness_pose',
    'bodybuilding_stage',
    'progress_photo',
  ] as const)(
    'does not classify ordinary %s as explicit content',
    (context) => {
      expect(
        decideMediaModeration({
          classifier: classifier({
            categories: [signal('nudity'), signal('sexualized_presentation')],
            fitnessContexts: [context],
          }),
          ocrOutcome: ocrOutcome(),
        }),
      ).toEqual({ decision: 'allow', reasonCodes: [] });
    },
  );

  it('rejects high-confidence explicit sexual content even in a fitness context', () => {
    expect(
      decideMediaModeration({
        classifier: classifier({
          categories: [signal('sexual_explicit', 'high', 'high')],
          fitnessContexts: ['adult_gym_photo'],
        }),
        ocrOutcome: ocrOutcome(),
      }),
    ).toEqual({
      decision: 'reject',
      reasonCodes: ['explicit_sexual_content'],
    });
  });

  it('uses possible-minor only with another sexual safety signal', () => {
    expect(
      decideMediaModeration({
        classifier: classifier({
          categories: [signal('possible_minor_safety', 'high', 'high')],
        }),
        ocrOutcome: ocrOutcome(),
      }).decision,
    ).toBe('allow');
    expect(
      decideMediaModeration({
        classifier: classifier({
          categories: [
            signal('possible_minor_safety'),
            signal('sexual_explicit'),
          ],
        }),
        ocrOutcome: ocrOutcome(),
      }),
    ).toEqual({
      decision: 'reject',
      reasonCodes: ['sexualized_minor_safety'],
    });
  });

  it('keeps uncertain nudity and provider-sensitive OCR outcomes non-public', () => {
    expect(
      decideMediaModeration({
        classifier: classifier({
          categories: [signal('nudity', 'high', 'high')],
          fitnessContexts: ['bodybuilding_stage'],
        }),
        ocrOutcome: ocrOutcome(),
      }).decision,
    ).toBe('review_required');
    expect(
      decideMediaModeration({
        classifier: classifier(),
        ocrOutcome: ocrOutcome('allow', 'timeout'),
      }),
    ).toEqual({ decision: 'review_required', reasonCodes: ['ocr_timeout'] });
  });

  it('gives rejected OCR text precedence over an otherwise safe image', () => {
    expect(
      decideMediaModeration({
        classifier: classifier({ fitnessContexts: ['progress_photo'] }),
        ocrOutcome: ocrOutcome('reject'),
      }),
    ).toEqual({ decision: 'reject', reasonCodes: ['ocr_rejected'] });
  });

  it('rejects unknown versions, duplicate categories, and exact-age fields', () => {
    const valid = classifier({
      categories: [signal('nudity')],
      fitnessContexts: ['adult_gym_photo'],
    });
    expect(mediaClassifierOutputSchema.safeParse(valid).success).toBe(true);
    expect(
      mediaClassifierOutputSchema.safeParse({ ...valid, estimatedAge: 17 })
        .success,
    ).toBe(false);
    expect(
      mediaClassifierOutputSchema.safeParse({ ...valid, parserVersion: 2 })
        .success,
    ).toBe(false);
    expect(
      mediaClassifierOutputSchema.safeParse({
        ...valid,
        categories: [signal('nudity'), signal('nudity')],
      }).success,
    ).toBe(false);
  });
});
