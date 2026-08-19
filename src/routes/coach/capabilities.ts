import { DEFAULT_COACH_QUESTION_SCOPES } from '../../modules/coach/agents/index.js';

export const COACH_CAPABILITIES_SCHEMA_VERSION = 11 as const;

export type CoachCapabilities = {
  schemaVersion: typeof COACH_CAPABILITIES_SCHEMA_VERSION;
  questions: {
    structuredAnswer: boolean;
    availableScopes: Array<(typeof DEFAULT_COACH_QUESTION_SCOPES)[number]>;
    readOnly: true;
    automaticApplication: false;
  };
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
  questions: {
    structuredAnswer:
      input.nutritionStructuredStrategyProposal ||
      input.strengthStructuredStrategyProposal,
    availableScopes: [...DEFAULT_COACH_QUESTION_SCOPES],
    readOnly: true,
    automaticApplication: false,
  },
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
