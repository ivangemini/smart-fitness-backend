import type { ZodType } from 'zod';

import {
  StructuredModelClientError,
  type StructuredModelClient,
  type StructuredModelProfile,
  type StructuredModelUsage,
  type StructuredModelValidationIssue,
} from './structured-model-client.js';

export const STRUCTURED_SUBAGENT_REJECTED_CODE =
  'COACH_STRUCTURED_OUTPUT_INVALID' as const;

export type StructuredSubagentDefinition<TOutput> = {
  name: string;
  modelProfile?: StructuredModelProfile;
  schemaVersion: string;
  promptVersion: string;
  systemPrompt: string;
  outputSchema: ZodType<TOutput>;
  maxAttempts?: number;
  validateOutput?: (
    output: TOutput,
  ) =>
    | StructuredModelValidationIssue[]
    | Promise<StructuredModelValidationIssue[]>;
};

export type StructuredSubagentResult<TOutput> = {
  output: TOutput;
  provider: string;
  model: string;
  attempts: number;
  latencyMs: number;
  usage?: StructuredModelUsage;
};

export class StructuredSubagentRejectedError extends Error {
  readonly code = STRUCTURED_SUBAGENT_REJECTED_CODE;
  readonly agentName: string;
  readonly attempts: number;
  readonly issues: StructuredModelValidationIssue[];

  constructor(input: {
    agentName: string;
    attempts: number;
    issues: StructuredModelValidationIssue[];
  }) {
    super(`${input.agentName} returned invalid structured output`);
    this.name = 'StructuredSubagentRejectedError';
    this.agentName = input.agentName;
    this.attempts = input.attempts;
    this.issues = input.issues;
  }
}

const normalizeMaxAttempts = (value: number | undefined): number => {
  const attempts = value ?? 3;
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 3) {
    throw new Error(
      'Structured subagent maxAttempts must be an integer from 1 to 3',
    );
  }
  return attempts;
};

const toValidationIssues = (
  issues: ReadonlyArray<{
    path: PropertyKey[];
    code: string;
    message: string;
  }>,
): StructuredModelValidationIssue[] =>
  issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.map(String).join('.') : '$',
    code: issue.code,
    message: issue.message,
  }));

const mergeUsage = (
  current: StructuredModelUsage | undefined,
  next: StructuredModelUsage | undefined,
): StructuredModelUsage | undefined => {
  if (!current && !next) {
    return undefined;
  }
  return {
    ...((current?.inputTokens ?? next?.inputTokens) === undefined
      ? {}
      : {
          inputTokens: (current?.inputTokens ?? 0) + (next?.inputTokens ?? 0),
        }),
    ...((current?.outputTokens ?? next?.outputTokens) === undefined
      ? {}
      : {
          outputTokens:
            (current?.outputTokens ?? 0) + (next?.outputTokens ?? 0),
        }),
  };
};

export const runStructuredSubagent = async <TOutput>(input: {
  client: StructuredModelClient;
  definition: StructuredSubagentDefinition<TOutput>;
  context: Record<string, unknown>;
}): Promise<StructuredSubagentResult<TOutput>> => {
  const maxAttempts = normalizeMaxAttempts(input.definition.maxAttempts);
  let validationIssues: StructuredModelValidationIssue[] = [];
  let totalLatencyMs = 0;
  let totalUsage: StructuredModelUsage | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await input.client.generateStructured({
        agentName: input.definition.name,
        ...(input.definition.modelProfile
          ? { modelProfile: input.definition.modelProfile }
          : {}),
        schemaVersion: input.definition.schemaVersion,
        promptVersion: input.definition.promptVersion,
        systemPrompt: input.definition.systemPrompt,
        input: input.context,
        attempt,
        validationIssues,
      });
      totalLatencyMs += response.latencyMs;
      totalUsage = mergeUsage(totalUsage, response.usage);

      const parsed = input.definition.outputSchema.safeParse(response.output);
      if (!parsed.success) {
        validationIssues = toValidationIssues(parsed.error.issues);
      } else {
        validationIssues = input.definition.validateOutput
          ? await input.definition.validateOutput(parsed.data)
          : [];
        if (validationIssues.length === 0) {
          return {
            output: parsed.data,
            provider: response.provider,
            model: response.model,
            attempts: attempt,
            latencyMs: totalLatencyMs,
            ...(totalUsage ? { usage: totalUsage } : {}),
          };
        }
      }

      if (attempt === maxAttempts) {
        throw new StructuredSubagentRejectedError({
          agentName: input.definition.name,
          attempts: attempt,
          issues: validationIssues,
        });
      }
    } catch (error) {
      if (error instanceof StructuredSubagentRejectedError) {
        throw error;
      }
      if (!(error instanceof StructuredModelClientError)) {
        throw error;
      }
      if (!error.retryable || attempt === maxAttempts) {
        throw error;
      }
    }
  }

  throw new StructuredSubagentRejectedError({
    agentName: input.definition.name,
    attempts: maxAttempts,
    issues: validationIssues,
  });
};
