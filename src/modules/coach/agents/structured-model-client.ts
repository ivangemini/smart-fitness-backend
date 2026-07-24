export type StructuredModelValidationIssue = {
  path: string;
  code: string;
  message: string;
};

export type StructuredModelUsage = {
  inputTokens?: number;
  outputTokens?: number;
};

export type StructuredModelProfile = 'nutrition' | 'strength' | 'combined';

export type StructuredModelRequest = {
  agentName: string;
  modelProfile?: StructuredModelProfile;
  schemaVersion: string;
  promptVersion: string;
  systemPrompt: string;
  input: Record<string, unknown>;
  attempt: number;
  validationIssues: StructuredModelValidationIssue[];
};

export type StructuredModelResponse = {
  provider: string;
  model: string;
  output: unknown;
  latencyMs: number;
  usage?: StructuredModelUsage;
};

export interface StructuredModelClient {
  generateStructured(
    request: StructuredModelRequest,
  ): Promise<StructuredModelResponse>;
}

export class StructuredModelClientError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;

  constructor(input: {
    code: string;
    message: string;
    retryable: boolean;
    details?: Record<string, unknown>;
  }) {
    super(input.message);
    this.name = 'StructuredModelClientError';
    this.code = input.code;
    this.retryable = input.retryable;
    if (input.details !== undefined) {
      this.details = input.details;
    }
  }
}
