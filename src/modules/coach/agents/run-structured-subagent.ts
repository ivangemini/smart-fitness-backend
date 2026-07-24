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

export type StructuredSubagentTelemetry = {
  provider: string;
  model: string;
  latencyMs: number;
  usage?: StructuredModelUsage;
};

export type StructuredSubagentResult<TOutput> = StructuredSubagentTelemetry & {
  output: TOutput;
  attempts: number;
};

export class StructuredSubagentRejectedError extends Error {
  readonly code = STRUCTURED_SUBAGENT_REJECTED_CODE;
  readonly agentName: string;
  readonly attempts: number;
  readonly issues: StructuredModelValidationIssue[];
  readonly provider?: string;
  readonly model?: string;
  readonly latencyMs: number;
  readonly usage?: StructuredModelUsage;

  constructor(input: {
    agentName: string;
    attempts: number;
    issues: StructuredModelValidationIssue[];
    provider?: string;
    model?: string;
    latencyMs?: number;
    usage?: StructuredModelUsage;
  }) {
    super(`${input.agentName} returned invalid structured output`);
    this.name = 'StructuredSubagentRejectedError';
    this.agentName = input.agentName;
    this.attempts = input.attempts;
    this.issues = input.issues;
    if (input.provider !== undefined) this.provider = input.provider;
    if (input.model !== undefined) this.model = input.model;
    this.latencyMs = input.latencyMs ?? 0;
    if (input.usage !== undefined) this.usage = input.usage;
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
  let provider: string | undefined;
  let model: string | undefined;

  const createRejectedError = (attempts: number) =>
    new StructuredSubagentRejectedError({
      agentName: input.definition.name,
      attempts,
      issues: validationIssues,
      ...(provider === undefined ? {} : { provider }),
      ...(model === undefined ? {} : { model }),
      latencyMs: totalLatencyMs,
      ...(totalUsage === undefined ? {} : { usage: totalUsage }),
    });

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
      provider = response.provider;
      model = response.model;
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
        throw createRejectedError(attempt);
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

  throw createRejectedError(maxAttempts);
};
