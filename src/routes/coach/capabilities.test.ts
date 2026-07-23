import { describe, expect, it } from 'vitest';

import {
  buildCoachCapabilities,
  COACH_CAPABILITIES_SCHEMA_VERSION,
} from './capabilities.js';

describe('coach capabilities', () => {
  it('keeps structured strategy and confirmation disabled without a provider', () => {
    expect(buildCoachCapabilities({ structuredStrategyProposal: false })).toEqual({
      schemaVersion: COACH_CAPABILITIES_SCHEMA_VERSION,
      nutrition: {
        deterministicReview: true,
        deterministicTargetProposal: true,
        structuredStrategyProposal: false,
        structuredStrategyConfirmation: false,
        strategyRequiresConfirmation: true,
      },
    });
  });

  it('exposes safe strategy preview and confirmation flags when configured', () => {
    const capabilities = buildCoachCapabilities({ structuredStrategyProposal: true });

    expect(capabilities).toEqual({
      schemaVersion: 2,
      nutrition: {
        deterministicReview: true,
        deterministicTargetProposal: true,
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
