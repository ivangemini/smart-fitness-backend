export const COACH_CAPABILITIES_SCHEMA_VERSION = 3 as const;

export type CoachCapabilities = {
  schemaVersion: typeof COACH_CAPABILITIES_SCHEMA_VERSION;
  nutrition: {
    deterministicReview: true;
    deterministicTargetProposal: true;
    structuredStrategyProposal: boolean;
    structuredStrategyConfirmation: boolean;
    strategyRequiresConfirmation: true;
  };
  strength: {
    deterministicReview: true;
    deterministicMockProposal: true;
    structuredStrategyProposal: boolean;
    structuredStrategyConfirmation: false;
    strategyRequiresConfirmation: true;
  };
};

export const buildCoachCapabilities = (input: {
  nutritionStructuredStrategyProposal: boolean;
  strengthStructuredStrategyProposal: boolean;
}): CoachCapabilities => ({
  schemaVersion: COACH_CAPABILITIES_SCHEMA_VERSION,
  nutrition: {
    deterministicReview: true,
    deterministicTargetProposal: true,
    structuredStrategyProposal: input.nutritionStructuredStrategyProposal,
    structuredStrategyConfirmation: input.nutritionStructuredStrategyProposal,
    strategyRequiresConfirmation: true,
  },
  strength: {
    deterministicReview: true,
    deterministicMockProposal: true,
    structuredStrategyProposal: input.strengthStructuredStrategyProposal,
    structuredStrategyConfirmation: false,
    strategyRequiresConfirmation: true,
  },
});
