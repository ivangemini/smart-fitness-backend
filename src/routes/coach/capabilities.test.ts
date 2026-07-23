import { describe, expect, it } from 'vitest';

import {
  buildCoachCapabilities,
  COACH_CAPABILITIES_SCHEMA_VERSION,
} from './capabilities.js';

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
    });
  });

  it('exposes both revision-safe confirmations when the provider is configured', () => {
    const capabilities = buildCoachCapabilities({
      nutritionStructuredStrategyProposal: true,
      strengthStructuredStrategyProposal: true,
    });

    expect(capabilities).toEqual({
      schemaVersion: 4,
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
    });
    expect(JSON.stringify(capabilities)).not.toContain('apiKey');
    expect(JSON.stringify(capabilities)).not.toContain('model');
    expect(JSON.stringify(capabilities)).not.toContain('baseUrl');
  });
});
