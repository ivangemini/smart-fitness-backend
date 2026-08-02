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

describe('coach capabilities', () => {
  it('keeps structured strategies disabled without a provider', () => {
    expect(
      buildCoachCapabilities({
        nutritionStructuredStrategyProposal: false,
        strengthStructuredStrategyProposal: false,
      }),
    ).toEqual({
      schemaVersion: COACH_CAPABILITIES_SCHEMA_VERSION,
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

  it('advertises reconciliation and separate Combined confirmations independently', () => {
    const capabilities = buildCoachCapabilities({
      nutritionStructuredStrategyProposal: true,
      strengthStructuredStrategyProposal: true,
    });

    expect(capabilities).toEqual({
      schemaVersion: 10,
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
    expect(capabilities.combined.effectiveStrengthConfirmation).toBe(true);
    expect(capabilities.combined.nutritionConfirmation).toBe(true);
    expect(capabilities.combined.nutritionReconciliation).toBe(true);
    expect(capabilities.combined.automaticApplication).toBe(false);
    expect(capabilities.combined.proposalRequiresExplicitConfirmation).toBe(
      true,
    );
    expect(JSON.stringify(capabilities)).not.toContain('apiKey');
    expect(JSON.stringify(capabilities)).not.toContain('model');
    expect(JSON.stringify(capabilities)).not.toContain('baseUrl');
  });
});
