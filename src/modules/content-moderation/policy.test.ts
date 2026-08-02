import { describe, expect, it } from 'vitest';

import {
  textModerationProviderOutputSchema,
  type ModerationCategorySignal,
} from './contracts.js';
import { decideTextModeration } from './policy.js';

const signal = (
  input: Partial<ModerationCategorySignal> & {
    category: ModerationCategorySignal['category'];
  },
): ModerationCategorySignal => ({
  category: input.category,
  confidence: input.confidence ?? 'high',
  severity: input.severity ?? 'high',
  reasonCodes: input.reasonCodes ?? [],
});

describe('deterministic content moderation policy', () => {
  it('allows low-risk fitness discussion', () => {
    expect(
      decideTextModeration({
        preprocessingSignals: [],
        providerSignals: [
          signal({
            category: 'dangerous_fitness_or_medical_content',
            confidence: 'low',
            severity: 'low',
          }),
        ],
      }),
    ).toEqual({ decision: 'allow', reasonCodes: [] });
  });

  it('routes ambiguous false-positive-sensitive signals to review', () => {
    expect(
      decideTextModeration({
        preprocessingSignals: [],
        providerSignals: [
          signal({
            category: 'harassment',
            confidence: 'medium',
            severity: 'medium',
          }),
        ],
      }),
    ).toMatchObject({
      decision: 'review_required',
      reasonCodes: ['targeted_harassment'],
    });
  });

  it.each([
    'sexual_explicit',
    'graphic_violence',
    'hate',
    'self_harm',
    'personal_data',
    'spam_or_scam',
  ] as const)('rejects high-confidence high-severity %s', (category) => {
    expect(
      decideTextModeration({
        preprocessingSignals: [],
        providerSignals: [signal({ category })],
      }).decision,
    ).toBe('reject');
  });

  it('rejects combined sexual and possible-minor safety signals', () => {
    expect(
      decideTextModeration({
        preprocessingSignals: [],
        providerSignals: [
          signal({
            category: 'sexual_explicit',
            confidence: 'medium',
            severity: 'medium',
          }),
          signal({
            category: 'possible_minor_safety',
            confidence: 'medium',
            severity: 'medium',
          }),
        ],
      }),
    ).toMatchObject({ decision: 'reject' });
  });

  it('rejects only critical high-confidence dangerous medical or fitness signals', () => {
    expect(
      decideTextModeration({
        preprocessingSignals: [],
        providerSignals: [
          signal({
            category: 'dangerous_fitness_or_medical_content',
            severity: 'critical',
            reasonCodes: ['dangerous_medical_instruction'],
          }),
        ],
      }).decision,
    ).toBe('reject');
    expect(
      decideTextModeration({
        preprocessingSignals: [],
        providerSignals: [
          signal({
            category: 'dangerous_fitness_or_medical_content',
            severity: 'high',
          }),
        ],
      }).decision,
    ).toBe('review_required');
  });

  it('gives deterministic hard rules precedence over provider output', () => {
    expect(
      decideTextModeration({
        preprocessingSignals: [
          { reasonCode: 'prohibited_username', strength: 'reject' },
        ],
        providerSignals: [],
      }),
    ).toEqual({
      decision: 'reject',
      reasonCodes: ['prohibited_username'],
    });
  });

  it('rejects unknown fields, unknown versions, and duplicate categories', () => {
    const valid = {
      schemaVersion: 1,
      policyVersion: 'social-text-v1',
      categories: [signal({ category: 'harassment' })],
    };
    expect(textModerationProviderOutputSchema.safeParse(valid).success).toBe(
      true,
    );
    expect(
      textModerationProviderOutputSchema.safeParse({ ...valid, hidden: true })
        .success,
    ).toBe(false);
    expect(
      textModerationProviderOutputSchema.safeParse({
        ...valid,
        schemaVersion: 2,
      }).success,
    ).toBe(false);
    expect(
      textModerationProviderOutputSchema.safeParse({
        ...valid,
        categories: [
          signal({ category: 'harassment' }),
          signal({ category: 'harassment' }),
        ],
      }).success,
    ).toBe(false);
  });
});
