import { describe, expect, it } from 'vitest';

import {
  calculateMacroCalories,
  createNutritionTargetProposal,
  NUTRITION_TARGET_UNRECONCILABLE_CODE,
  NutritionTargetProposalRejectedError,
} from './nutrition-target-proposal.worker.js';

describe('nutrition target proposal worker', () => {
  it('returns a no-op proposal when calories and macros are already within tolerance', () => {
    const proposal = createNutritionTargetProposal({
      calories: 2_000,
      protein: 150,
      carbs: 215,
      fats: 60,
    });

    expect(proposal.changed).toBe(false);
    expect(proposal.reason).toBe('already_consistent');
    expect(proposal.proposedTargets).toEqual(proposal.currentTargets);
    expect(Math.abs(proposal.calorieMathMismatchAfter)).toBeLessThanOrEqual(25);
  });

  it('reconciles a material mismatch with the smallest deterministic macro change', () => {
    const proposal = createNutritionTargetProposal({
      calories: 2_000,
      protein: 150,
      carbs: 200,
      fats: 60,
    });

    expect(proposal.changed).toBe(true);
    expect(proposal.reason).toBe('macro_calorie_mismatch');
    expect(proposal.proposedTargets.calories).toBe(2_000);
    expect(proposal.proposedTargets.protein).toBe(150);
    expect(proposal.proposedTargets.fats).toBe(60);
    expect(proposal.proposedTargets.carbs).toBe(215);
    expect(calculateMacroCalories(proposal.proposedTargets)).toBe(2_000);
    expect(proposal.calorieMathMismatchAfter).toBe(0);
    expect(proposal.requiresConfirmation).toBe(true);
  });

  it('throws a typed rejection when no single macro can absorb the mismatch safely', () => {
    try {
      createNutritionTargetProposal({
        calories: 100,
        protein: 50,
        carbs: 50,
        fats: 10,
      });
      throw new Error('Expected nutrition target proposal rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(NutritionTargetProposalRejectedError);
      expect(error).toMatchObject({
        code: NUTRITION_TARGET_UNRECONCILABLE_CODE,
        details: {
          currentTargets: { calories: 100, protein: 50, carbs: 50, fats: 10 },
          calorieMathMismatch: -390,
        },
      });
    }
  });
});
