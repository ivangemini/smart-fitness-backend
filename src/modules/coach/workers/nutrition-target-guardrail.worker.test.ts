import { describe, expect, it } from 'vitest';

import { validateNutritionTargetProposal } from './nutrition-target-guardrail.worker.js';
import type { NutritionTargetProposal } from './nutrition-target-proposal.worker.js';

const makeProposal = (
  currentTargets: NutritionTargetProposal['currentTargets'],
  proposedTargets: NutritionTargetProposal['proposedTargets'],
): NutritionTargetProposal => ({
  policyVersion: 'nutrition-target-proposal-v1',
  proposalType: 'macro_reconciliation',
  currentTargets,
  proposedTargets,
  changes: {
    calories: proposedTargets.calories - currentTargets.calories,
    protein: proposedTargets.protein - currentTargets.protein,
    carbs: proposedTargets.carbs - currentTargets.carbs,
    fats: proposedTargets.fats - currentTargets.fats,
  },
  currentMacroCalories:
    currentTargets.protein * 4 +
    currentTargets.carbs * 4 +
    currentTargets.fats * 9,
  proposedMacroCalories:
    proposedTargets.protein * 4 +
    proposedTargets.carbs * 4 +
    proposedTargets.fats * 9,
  calorieMathMismatchBefore: 0,
  calorieMathMismatchAfter: 0,
  changed: true,
  reason: 'macro_calorie_mismatch',
  requiresConfirmation: true,
});

describe('nutrition target guardrail worker', () => {
  it('validates a small calorie-neutral macro reconciliation', () => {
    const result = validateNutritionTargetProposal(
      makeProposal(
        { calories: 2_000, protein: 150, carbs: 200, fats: 60 },
        { calories: 2_000, protein: 150, carbs: 215, fats: 60 },
      ),
    );

    expect(result.status).toBe('valid');
    expect(result.issues).toEqual([]);
    expect(result.approvedForAutomaticApply).toBe(false);
    expect(result.requiresConfirmation).toBe(true);
  });

  it('requires modification when a proposal crosses only a soft change limit', () => {
    const result = validateNutritionTargetProposal(
      makeProposal(
        { calories: 2_000, protein: 150, carbs: 200, fats: 60 },
        { calories: 2_000, protein: 171, carbs: 194, fats: 60 },
      ),
    );

    expect(result.status).toBe('modify');
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: 'NUTRITION_PROTEIN_CHANGE_REVIEW',
        severity: 'warning',
      }),
    ]);
  });

  it('blocks aggressive target changes and large macro-calorie mismatches', () => {
    const result = validateNutritionTargetProposal(
      makeProposal(
        { calories: 2_000, protein: 150, carbs: 200, fats: 60 },
        { calories: 1_500, protein: 80, carbs: 100, fats: 20 },
      ),
    );

    expect(result.status).toBe('blocked');
    expect(result.issues.some((issue) => issue.severity === 'block')).toBe(
      true,
    );
  });
});
