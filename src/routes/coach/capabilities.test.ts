import { describe, expect, it } from 'vitest';

import {
  buildCoachCapabilities,
  COACH_CAPABILITIES_SCHEMA_VERSION,
} from './capabilities.js';

const safetyRecovery = {
  deterministicReview: true,
  limitationSync: true,
  recoveryCheckInSync: true,
} as const;

describe('coach capabilities', () => {
  it('keeps structured strategies disabled without a provider while exposing deterministic safety', () => {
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
      safetyRecovery,
    });
  });

  it('exposes strategy confirmations and Safety Recovery when configured', () => {
    const capabilities = buildCoachCapabilities({
      nutritionStructuredStrategyProposal: true,
      strengthStructuredStrategyProposal: true,
    });

    expect(capabilities).toEqual({
      schemaVersion: 5,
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
      safetyRecovery,
    });
    expect(JSON.stringify(capabilities)).not.toContain('apiKey');
    expect(JSON.stringify(capabilities)).not.toContain('model');
    expect(JSON.stringify(capabilities)).not.toContain('baseUrl');
  });
});
