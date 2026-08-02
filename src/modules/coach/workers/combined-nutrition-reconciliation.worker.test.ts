import { describe, expect, it } from 'vitest';

import {
  reconcileCombinedNutrition,
  type CombinedNutritionReconciliationInput,
} from './combined-nutrition-reconciliation.worker.js';

const input = (
  overrides: Partial<CombinedNutritionReconciliationInput> = {},
): CombinedNutritionReconciliationInput => ({
  nutrition: {
    status: 'ready',
    currentTargets: { calories: 2400, protein: 160, carbs: 280, fats: 70 },
    proposedTargets: { calories: 2400, protein: 165, carbs: 275, fats: 70 },
    changed: true,
    ...overrides.nutrition,
  },
  effectiveStrength: {
    status: 'modify',
    loadMultiplier: 0.8,
    proposedTonnage: 1000,
    effectiveTonnage: 800,
    ...overrides.effectiveStrength,
  },
  safety: {
    status: 'modify',
    recommendedLoadMultiplier: 0.8,
    ...overrides.safety,
  },
});

describe('Combined Nutrition reconciliation', () => {
  it('preserves an energy-neutral macro proposal under reduced training load', () => {
    expect(reconcileCombinedNutrition(input())).toEqual({
      policyVersion: 'combined-nutrition-reconciliation-v1',
      status: 'aligned',
      decision: 'preserve_proposal',
      currentCalories: 2400,
      proposedCalories: 2400,
      energyDeltaCalories: 0,
      safetyLoadMultiplier: 0.8,
      effectiveTrainingLoadRatio: 0.8,
      reasonCodes: [
        'macro_only_energy_preserved',
        'reduced_training_load_observed',
      ],
      approvedForConfirmation: true,
      requiresExplicitConfirmation: true,
      automaticApplication: false,
    });
  });

  it('holds any calorie-changing proposal until a separate energy policy exists', () => {
    expect(
      reconcileCombinedNutrition(
        input({
          nutrition: {
            status: 'ready',
            currentTargets: {
              calories: 2400,
              protein: 160,
              carbs: 280,
              fats: 70,
            },
            proposedTargets: {
              calories: 2500,
              protein: 165,
              carbs: 300,
              fats: 70,
            },
            changed: true,
          },
          effectiveStrength: {
            status: 'ready',
            loadMultiplier: 1,
            proposedTonnage: 1000,
            effectiveTonnage: 1000,
          },
          safety: { status: 'ready', recommendedLoadMultiplier: 1 },
        }),
      ),
    ).toMatchObject({
      status: 'needs_review',
      decision: 'hold_for_review',
      energyDeltaCalories: 100,
      reasonCodes: [
        'energy_change_policy_unavailable',
        'normal_training_load_observed',
      ],
      approvedForConfirmation: false,
      automaticApplication: false,
    });
  });

  it('fails closed when Safety or the effective plan is blocked', () => {
    expect(
      reconcileCombinedNutrition(
        input({
          effectiveStrength: {
            status: 'blocked',
            loadMultiplier: 1,
            proposedTonnage: 1000,
            effectiveTonnage: null,
          },
          safety: { status: 'blocked', recommendedLoadMultiplier: 1 },
        }),
      ),
    ).toMatchObject({
      status: 'blocked',
      decision: 'blocked',
      reasonCodes: ['combined_safety_blocked'],
      approvedForConfirmation: false,
    });
  });

  it('returns not applicable when a child proposal is unavailable', () => {
    expect(
      reconcileCombinedNutrition(
        input({
          nutrition: {
            status: 'needs_input',
            currentTargets: null,
            proposedTargets: null,
            changed: null,
          },
          effectiveStrength: {
            status: 'needs_input',
            loadMultiplier: 1,
            proposedTonnage: null,
            effectiveTonnage: null,
          },
          safety: { status: 'needs_input', recommendedLoadMultiplier: 1 },
        }),
      ),
    ).toMatchObject({
      status: 'not_applicable',
      decision: 'not_applicable',
      reasonCodes: ['nutrition_proposal_unavailable'],
      approvedForConfirmation: false,
    });
  });

  it('rejects contradictory Safety and effective-plan load multipliers', () => {
    expect(() =>
      reconcileCombinedNutrition(
        input({
          effectiveStrength: {
            status: 'modify',
            loadMultiplier: 0.7,
            proposedTonnage: 1000,
            effectiveTonnage: 700,
          },
        }),
      ),
    ).toThrow('load multipliers disagree');
  });

  it('rejects effective tonnage above the proposed tonnage', () => {
    expect(() =>
      reconcileCombinedNutrition(
        input({
          effectiveStrength: {
            status: 'ready',
            loadMultiplier: 1,
            proposedTonnage: 1000,
            effectiveTonnage: 1001,
          },
          safety: { status: 'ready', recommendedLoadMultiplier: 1 },
        }),
      ),
    ).toThrow('Invalid Combined Nutrition reconciliation tonnage');
  });
});
