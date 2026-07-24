export const COACH_CAPABILITIES_SCHEMA_VERSION = 10 as const;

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
    structuredStrategyConfirmation: boolean;
    strategyRequiresConfirmation: true;
  };
  safety: {
    deterministicRecoveryReview: true;
    revisionedLimitations: true;
    revisionedRecoveryCheckIns: true;
    automaticApplication: false;
  };
  combined: {
    deterministicReview: true;
    deterministicProposalReview: true;
    proposalRequiresExplicitConfirmation: true;
    effectiveStrengthConfirmation: true;
    nutritionConfirmation: true;
    nutritionReconciliation: true;
    automaticApplication: false;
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
    structuredStrategyConfirmation: input.strengthStructuredStrategyProposal,
    strategyRequiresConfirmation: true,
  },
  safety: {
    deterministicRecoveryReview: true,
    revisionedLimitations: true,
    revisionedRecoveryCheckIns: true,
    automaticApplication: false,
  },
  combined: {
    deterministicReview: true,
    deterministicProposalReview: true,
    proposalRequiresExplicitConfirmation: true,
    effectiveStrengthConfirmation: true,
    nutritionConfirmation: true,
    nutritionReconciliation: true,
    automaticApplication: false,
  },
});
