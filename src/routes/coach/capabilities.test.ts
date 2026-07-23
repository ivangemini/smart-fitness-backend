import { describe, expect, it } from 'vitest';

import {
  buildCoachCapabilities,
  COACH_CAPABILITIES_SCHEMA_VERSION,
} from './capabilities.js';

describe('coach capabilities', () => {
  it('keeps structured strategy disabled without a configured provider', () => {
    expect(buildCoachCapabilities({ structuredStrategyProposal: false })).toEqual({
      schemaVersion: COACH_CAPABILITIES_SCHEMA_VERSION,
      nutrition: {
        deterministicReview: true,
        deterministicTargetProposal: true,
        structuredStrategyProposal: false,
        strategyRequiresConfirmation: true,
      },
    });
  });

  it('exposes only the safe strategy availability flag when configured', () => {
    const capabilities = buildCoachCapabilities({ structuredStrategyProposal: true });

    expect(capabilities.nutrition.structuredStrategyProposal).toBe(true);
    expect(JSON.stringify(capabilities)).not.toContain('apiKey');
    expect(JSON.stringify(capabilities)).not.toContain('model');
    expect(JSON.stringify(capabilities)).not.toContain('baseUrl');
  });
});
