import {
  knowledgeEditorialArticleDraftSchema,
  knowledgeEditorialClaimVerificationSetSchema,
  knowledgeEditorialEvidencePackSchema,
  knowledgeEditorialQuizDraftSchema,
  knowledgeEditorialQuizValidationSetSchema,
  type KnowledgeEditorialArticleDraft,
  type KnowledgeEditorialClaimVerification,
  type KnowledgeEditorialEvidencePack,
  type KnowledgeEditorialQuizDraft,
  type KnowledgeEditorialQuizValidation,
} from './editorial-contracts.js';
import { assertKnowledgeEditorialEvidencePackReady } from './editorial-preflight.js';
import {
  evaluateKnowledgeEditorialReadiness,
  type KnowledgeEditorialReadinessDecision,
} from './editorial-readiness.js';

export interface KnowledgeEditorialModelClient {
  generateArticleDraft(input: KnowledgeEditorialEvidencePack): Promise<unknown>;
  verifyClaims(input: {
    evidencePack: KnowledgeEditorialEvidencePack;
    draft: KnowledgeEditorialArticleDraft;
  }): Promise<unknown>;
  generateQuiz(input: {
    evidencePack: KnowledgeEditorialEvidencePack;
    draft: KnowledgeEditorialArticleDraft;
    claimVerifications: readonly KnowledgeEditorialClaimVerification[];
  }): Promise<unknown>;
  validateQuiz(input: {
    evidencePack: KnowledgeEditorialEvidencePack;
    draft: KnowledgeEditorialArticleDraft;
    claimVerifications: readonly KnowledgeEditorialClaimVerification[];
    quizDraft: KnowledgeEditorialQuizDraft;
  }): Promise<unknown>;
}

export type KnowledgeEditorialPipelineResult = {
  evidencePack: KnowledgeEditorialEvidencePack;
  draft: KnowledgeEditorialArticleDraft;
  claimVerifications: KnowledgeEditorialClaimVerification[];
  quizDraft: KnowledgeEditorialQuizDraft;
  quizValidations: KnowledgeEditorialQuizValidation[];
  decision: KnowledgeEditorialReadinessDecision;
};

export const runKnowledgeEditorialPipeline = async (input: {
  modelClient: KnowledgeEditorialModelClient;
  evidencePack: KnowledgeEditorialEvidencePack;
}): Promise<KnowledgeEditorialPipelineResult> => {
  const evidencePack = knowledgeEditorialEvidencePackSchema.parse(
    input.evidencePack,
  );
  assertKnowledgeEditorialEvidencePackReady(evidencePack);

  const draft = knowledgeEditorialArticleDraftSchema.parse(
    await input.modelClient.generateArticleDraft(evidencePack),
  );
  const claimVerifications = knowledgeEditorialClaimVerificationSetSchema.parse(
    await input.modelClient.verifyClaims({
      evidencePack,
      draft,
    }),
  );
  const quizDraft = knowledgeEditorialQuizDraftSchema.parse(
    await input.modelClient.generateQuiz({
      evidencePack,
      draft,
      claimVerifications,
    }),
  );
  const quizValidations = knowledgeEditorialQuizValidationSetSchema.parse(
    await input.modelClient.validateQuiz({
      evidencePack,
      draft,
      claimVerifications,
      quizDraft,
    }),
  );
  const decision = evaluateKnowledgeEditorialReadiness({
    evidencePack,
    draft,
    claimVerifications,
    quizDraft,
    quizValidations,
  });

  return {
    evidencePack,
    draft,
    claimVerifications,
    quizDraft,
    quizValidations,
    decision,
  };
};
