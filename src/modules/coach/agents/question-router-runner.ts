import { AppError } from '../../../lib/errors.js';
import { runStructuredSubagent } from './run-structured-subagent.js';
import type { StructuredModelClient } from './structured-model-client.js';
import { createQuestionRouterAgentDefinition } from './question-router.js';
import type {
  CoachQuestionRouterOutput,
  CoachQuestionScope,
} from './question-router.contract.js';

export const COACH_QUESTION_MAX_LENGTH = 600;
export const DEFAULT_COACH_QUESTION_SCOPES = [
  'strength',
  'nutrition',
  'safety_recovery',
  'labs',
  'goal',
] as const satisfies readonly CoachQuestionScope[];

export type RouteCoachQuestionResult = {
  route: CoachQuestionRouterOutput;
  telemetry: {
    provider: string;
    model: string;
    attempts: number;
    latencyMs: number;
    usage?: { inputTokens?: number; outputTokens?: number };
  };
};

const normalizeQuestion = (question: string) => {
  const normalized = question.trim();
  if (!normalized || normalized.length > COACH_QUESTION_MAX_LENGTH) {
    throw new AppError(
      400,
      'COACH_INVALID_QUESTION',
      `question must contain between 1 and ${COACH_QUESTION_MAX_LENGTH} characters`,
    );
  }
  return normalized;
};

export const routeCoachQuestion = async (input: {
  client: StructuredModelClient;
  question: string;
  availableScopes?: readonly CoachQuestionScope[];
}): Promise<RouteCoachQuestionResult> => {
  const question = normalizeQuestion(input.question);
  const availableScopes = [
    ...(input.availableScopes ?? DEFAULT_COACH_QUESTION_SCOPES),
  ];
  const result = await runStructuredSubagent({
    client: input.client,
    definition: createQuestionRouterAgentDefinition(),
    context: {
      question,
      availableScopes,
    },
  });

  const routeScopesAvailable = result.output.scopes.every((scope) =>
    availableScopes.includes(scope),
  );
  if (!routeScopesAvailable) {
    throw new AppError(
      502,
      'COACH_QUESTION_ROUTER_SCOPE_VIOLATION',
      'Question router requested a data scope that is not available',
    );
  }

  return {
    route: result.output,
    telemetry: {
      provider: result.provider,
      model: result.model,
      attempts: result.attempts,
      latencyMs: result.latencyMs,
      ...(result.usage ? { usage: result.usage } : {}),
    },
  };
};
