import { AppError } from '../../../lib/errors.js';
import type { CoachQuestionEvidence } from '../question-evidence.js';
import { runStructuredSubagent } from './run-structured-subagent.js';
import type { StructuredModelClient } from './structured-model-client.js';
import { createQuestionAnswerAgentDefinition } from './question-answer.js';
import type { CoachQuestionAnswerOutput } from './question-answer.contract.js';
import type { CoachQuestionRouterOutput } from './question-router.contract.js';

export type AnswerCoachQuestionResult = {
  answer: CoachQuestionAnswerOutput;
  telemetry: {
    provider: string;
    model: string;
    attempts: number;
    latencyMs: number;
    usage?: { inputTokens?: number; outputTokens?: number };
  };
};

export const answerCoachQuestion = async (input: {
  client: StructuredModelClient;
  question: string;
  route: CoachQuestionRouterOutput;
  evidence: CoachQuestionEvidence;
}): Promise<AnswerCoachQuestionResult> => {
  if (input.route.intent === 'unsupported') {
    throw new AppError(
      400,
      'COACH_QUESTION_UNSUPPORTED',
      'Unsupported Coach questions must not be sent to the answer model',
    );
  }
  const routeScopes = [...input.route.scopes].sort();
  const evidenceScopes = [...input.evidence.scopes].sort();
  if (
    routeScopes.length !== evidenceScopes.length ||
    routeScopes.some((scope, index) => scope !== evidenceScopes[index])
  ) {
    throw new AppError(
      500,
      'COACH_QUESTION_EVIDENCE_SCOPE_MISMATCH',
      'Question evidence scopes do not match the approved route',
    );
  }

  const result = await runStructuredSubagent({
    client: input.client,
    definition: createQuestionAnswerAgentDefinition(input.route.scopes),
    context: {
      question: input.question.trim(),
      route: {
        intent: input.route.intent,
        scopes: input.route.scopes,
        exerciseQuery: input.route.exerciseQuery,
        labMarkerId: input.route.labMarkerId,
      },
      evidence: input.evidence,
    },
  });

  return {
    answer: result.output,
    telemetry: {
      provider: result.provider,
      model: result.model,
      attempts: result.attempts,
      latencyMs: result.latencyMs,
      ...(result.usage ? { usage: result.usage } : {}),
    },
  };
};
