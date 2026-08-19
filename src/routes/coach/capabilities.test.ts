import { describe, expect, it } from 'vitest';

import {
  buildCoachCapabilities,
  COACH_CAPABILITIES_SCHEMA_VERSION,
} from './capabilities.js';

const safetyCapabilities = {
  deterministicRecoveryReview: true,
  revisionedLimitations: true,
  revisionedRecoveryCheckIns: true,
  automaticApplication: false,
} as const;

const combinedCapabilities = {
  deterministicReview: true,
  deterministicProposalReview: true,
  proposalRequiresExplicitConfirmation: true,
  effectiveStrengthConfirmation: true,
  nutritionConfirmation: true,
  nutritionReconciliation: true,
  automaticApplication: false,
} as const;

const questionCapabilities = (structuredAnswer: boolean) => ({
  structuredAnswer,
  availableScopes: [
    'strength',
    'nutrition',
    'safety_recovery',
    'labs',
    'goal',
  ],
  readOnly: true,
  automaticApplication: false,
});

describe('coach capabilities', () => {
  it('keeps provider-backed capabilities disabled without a provider', () => {
    expect(
      buildCoachCapabilities({
        nutritionStructuredStrategyProposal: false,
        strengthStructuredStrategyProposal: false,
      }),
    ).toEqual({
      schemaVersion: COACH_CAPABILITIES_SCHEMA_VERSION,
      questions: questionCapabilities(false),
      nutrition: {
        deterministicReview: true,
        deterministicTargetProposal: true,
        structuredStrategyProposal: false,
        structuredStrategyConfirmation: false,
        strategyRequiresConfirmation: true,
      },
      strength: {
        deterministicReview: true,
        deterministicMockProposal: true,
        structuredStrategyProposal: false,
        structuredStrategyConfirmation: false,
        strategyRequiresConfirmation: true,
      },
      safety: safetyCapabilities,
      combined: combinedCapabilities,
    });
  });

  it('advertises bounded read-only questions with a configured provider', () => {
    const capabilities = buildCoachCapabilities({
      nutritionStructuredStrategyProposal: true,
      strengthStructuredStrategyProposal: true,
    });

    expect(capabilities).toEqual({
      schemaVersion: 13,
      questions: questionCapabilities(true),
      nutrition: {
        deterministicReview: true,
        deterministicTargetProposal: true,
        structuredStrategyProposal: true,
        structuredStrategyConfirmation: true,
        strategyRequiresConfirmation: true,
      },
      strength: {
        deterministicReview: true,
        deterministicMockProposal: true,
        structuredStrategyProposal: true,
        structuredStrategyConfirmation: true,
        strategyRequiresConfirmation: true,
      },
      safety: safetyCapabilities,
      combined: combinedCapabilities,
    });
    expect(capabilities.questions.availableScopes).toEqual([
      'strength',
      'nutrition',
      'safety_recovery',
      'labs',
      'goal',
    ]);
    expect(capabilities.questions.readOnly).toBe(true);
    expect(capabilities.questions.automaticApplication).toBe(false);
    expect(capabilities.combined.effectiveStrengthConfirmation).toBe(true);
    expect(capabilities.combined.nutritionConfirmation).toBe(true);
    expect(capabilities.combined.nutritionReconciliation).toBe(true);
    expect(JSON.stringify(capabilities)).not.toContain('apiKey');
    expect(JSON.stringify(capabilities)).not.toContain('model');
    expect(JSON.stringify(capabilities)).not.toContain('baseUrl');
  });
});
