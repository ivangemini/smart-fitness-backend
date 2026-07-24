import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import {
  createConfiguredStructuredModelClient,
  StructuredModelClientError,
  type StructuredModelClient,
} from '../modules/coach/agents/index.js';

const smokeOutputSchema = z
  .object({
    schemaVersion: z.literal(1),
    ok: z.literal(true),
    nonce: z.string().uuid(),
  })
  .strict();

const smokeConfigSchema = z.object({
  COACH_MODEL_ENABLED: z.literal('true'),
  COACH_MODEL_PROVIDER: z
    .literal('openai_compatible')
    .default('openai_compatible'),
  COACH_MODEL_BASE_URL: z.string().url(),
  COACH_MODEL_API_KEY: z.string().trim().min(1),
  COACH_MODEL_DEFAULT_MODEL: z.string().trim().min(1),
  COACH_MODEL_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .max(120_000)
    .default(20_000),
  COACH_MODEL_MAX_OUTPUT_TOKENS: z.coerce
    .number()
    .int()
    .min(64)
    .max(2_048)
    .default(256),
});

export type CoachModelSmokeConfig = z.infer<typeof smokeConfigSchema>;

export const loadCoachModelSmokeConfig = (
  source: NodeJS.ProcessEnv = process.env,
): CoachModelSmokeConfig => smokeConfigSchema.parse(source);

export type CoachModelSmokeReport = {
  status: 'ok';
  provider: string;
  model: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
};

export const runCoachModelSmoke = async (
  client: StructuredModelClient,
  options: { nonce?: string } = {},
): Promise<CoachModelSmokeReport> => {
  const nonce = options.nonce ?? randomUUID();
  const response = await client.generateStructured({
    agentName: 'provider_staging_smoke',
    schemaVersion: '1',
    promptVersion: 'provider-smoke-v1',
    systemPrompt:
      'Return one JSON object only. Copy schemaVersion, ok, and nonce exactly from the input. Do not add fields.',
    input: {
      schemaVersion: 1,
      ok: true,
      nonce,
    },
    attempt: 1,
    validationIssues: [],
  });

  const parsed = smokeOutputSchema.safeParse(response.output);
  if (!parsed.success || parsed.data.nonce !== nonce) {
    throw new StructuredModelClientError({
      code: 'MODEL_PROVIDER_SMOKE_OUTPUT_INVALID',
      message:
        'Model provider did not return the required smoke-check contract',
      retryable: false,
      details: {
        issueCount: parsed.success ? 1 : parsed.error.issues.length,
      },
    });
  }

  return {
    status: 'ok',
    provider: response.provider,
    model: response.model,
    latencyMs: response.latencyMs,
    ...(response.usage?.inputTokens === undefined
      ? {}
      : { inputTokens: response.usage.inputTokens }),
    ...(response.usage?.outputTokens === undefined
      ? {}
      : { outputTokens: response.usage.outputTokens }),
  };
};

const runCli = async (): Promise<void> => {
  try {
    const config = loadCoachModelSmokeConfig();
    const client = createConfiguredStructuredModelClient({
      COACH_MODEL_ENABLED: true,
      COACH_MODEL_PROVIDER: config.COACH_MODEL_PROVIDER,
      COACH_MODEL_BASE_URL: config.COACH_MODEL_BASE_URL,
      COACH_MODEL_API_KEY: config.COACH_MODEL_API_KEY,
      COACH_MODEL_DEFAULT_MODEL: config.COACH_MODEL_DEFAULT_MODEL,
      COACH_MODEL_TIMEOUT_MS: config.COACH_MODEL_TIMEOUT_MS,
      COACH_MODEL_MAX_OUTPUT_TOKENS: config.COACH_MODEL_MAX_OUTPUT_TOKENS,
    });
    if (!client) {
      throw new StructuredModelClientError({
        code: 'MODEL_PROVIDER_DISABLED',
        message: 'COACH_MODEL_ENABLED must be true for the staging smoke check',
        retryable: false,
      });
    }

    const report = await runCoachModelSmoke(client);
    process.stdout.write(`${JSON.stringify(report)}\n`);
  } catch (error) {
    const structuredError =
      error instanceof StructuredModelClientError
        ? error
        : new StructuredModelClientError({
            code: 'MODEL_PROVIDER_SMOKE_FAILED',
            message:
              error instanceof Error
                ? error.message
                : 'Model provider smoke check failed',
            retryable: false,
          });
    process.stderr.write(
      `${JSON.stringify({
        status: 'failed',
        code: structuredError.code,
        message: structuredError.message,
        retryable: structuredError.retryable,
      })}\n`,
    );
    process.exitCode = 1;
  }
};

const entrypoint = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entrypoint === import.meta.url) {
  await runCli();
}
