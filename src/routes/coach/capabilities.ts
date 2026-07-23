export const COACH_CAPABILITIES_SCHEMA_VERSION = 1 as const;

export type CoachCapabilities = {
  schemaVersion: typeof COACH_CAPABILITIES_SCHEMA_VERSION;
  nutrition: {
    deterministicReview: true;
    deterministicTargetProposal: true;
    structuredStrategyProposal: boolean;
    strategyRequiresConfirmation: true;
  };
};

export const buildCoachCapabilities = (input: {
  structuredStrategyProposal: boolean;
}): CoachCapabilities => ({
  schemaVersion: COACH_CAPABILITIES_SCHEMA_VERSION,
  nutrition: {
    deterministicReview: true,
    deterministicTargetProposal: true,
    structuredStrategyProposal: input.structuredStrategyProposal,
    strategyRequiresConfirmation: true,
  },
});
