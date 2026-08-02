import { describe, expect, it } from 'vitest';

import {
  buildNutritionAppliedChangeSummary,
  parseNutritionAppliedChangeSummary,
} from './nutrition-applied-change-summary.js';

const before = { calories: 2200, protein: 170, carbs: 250, fats: 70 };
const after = { calories: 2200, protein: 170, carbs: 222, fats: 70 };

describe('Nutrition applied change summary', () => {
  it('builds a bounded deterministic target-proposal summary', () => {
    expect(
      buildNutritionAppliedChangeSummary({
        result: {
          kind: 'nutrition-target-proposal',
          proposal: {
            policyVersion: 'nutrition-target-proposal-v1',
            reason: 'macro_calorie_mismatch',
          },
          guardrail: { policyVersion: 'nutrition-target-guardrail-v1' },
        },
        before,
        after,
      }),
    ).toEqual({
      schemaVersion: 1,
      kind: 'nutrition_targets',
      before,
      after,
      rationaleCodes: ['macro_calorie_mismatch'],
      policyReferences: [
        'nutrition-target-proposal-v1',
        'nutrition-target-guardrail-v1',
      ],
    });
  });

  it('deduplicates bounded strategy rationale and policy references', () => {
    expect(
      buildNutritionAppliedChangeSummary({
        result: {
          kind: 'nutrition-strategy-proposal',
          proposal: {
            schemaVersion: 'nutrition-strategy-v1',
            rationaleCodes: [
              'goal_alignment',
              'goal_alignment',
              'training_support',
            ],
          },
          guardrail: { policyVersion: 'nutrition-strategy-v1' },
        },
        before,
        after,
      }),
    ).toEqual({
      schemaVersion: 1,
      kind: 'nutrition_targets',
      before,
      after,
      rationaleCodes: ['goal_alignment', 'training_support'],
      policyReferences: ['nutrition-strategy-v1'],
    });
  });

  it('parses only the supported immutable schema', () => {
    expect(() =>
      parseNutritionAppliedChangeSummary({
        schemaVersion: 2,
        kind: 'nutrition_targets',
        before,
        after,
        rationaleCodes: ['macro_calorie_mismatch'],
        policyReferences: ['nutrition-target-proposal-v1'],
      }),
    ).toThrow();
    expect(() =>
      parseNutritionAppliedChangeSummary({
        schemaVersion: 1,
        kind: 'nutrition_targets',
        before,
        after,
        rationaleCodes: ['free_text_reason'],
        policyReferences: ['nutrition-target-proposal-v1'],
      }),
    ).toThrow();
  });
});
