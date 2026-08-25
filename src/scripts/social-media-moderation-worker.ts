import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { createProviderRuntime } from '../app/provider-runtime.js';
import { loadEnv } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import {
  ContentModerationOrchestrator,
  createConfiguredContentModerationProvider,
} from '../modules/content-moderation/index.js';
import {
  runWorkerClaimBatch,
  runWorkerLoop,
  WORKER_RUNTIME_MAX_BATCH_SIZE,
  WORKER_RUNTIME_MAX_ITERATIONS,
  WORKER_RUNTIME_MAX_POLL_INTERVAL_MS,
  WORKER_RUNTIME_MIN_POLL_INTERVAL_MS,
  type WorkerRuntimeDependencies,
  type WorkerRuntimeMode,
  type WorkerRuntimeSummary,
} from '../modules/worker-runtime/index.js';
import { createSocialMediaModerationWorker } from '../services/social-media-moderation/index.js';

const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_POLL_INTERVAL_MS = 5_000;

export const SOCIAL_MEDIA_MODERATION_PROCESS_SCHEMA_VERSION = 1 as const;
export const SOCIAL_MEDIA_MODERATION_PROCESS_EXIT_CODES = {
  success: 0,
  invalidArguments: 64,
  notReady: 69,
  failed: 70,
} as const;

export type SocialMediaModerationOperation = 'process' | 'recover';

export type SocialMediaModerationProcessCommand = {
  operation: SocialMediaModerationOperation;
  mode: WorkerRuntimeMode;
  batchSize: number;
  pollIntervalMs: number;
  maxIterations?: number;
};

export type SocialMediaModerationProcessSummary = WorkerRuntimeSummary & {
  workerSchemaVersion: typeof SOCIAL_MEDIA_MODERATION_PROCESS_SCHEMA_VERSION;
  worker: 'social_media_moderation';
  operation: SocialMediaModerationOperation;
};

export type SocialMediaModerationProcessResources = {
  runOne(operation: SocialMediaModerationOperation): Promise<number>;
  close(): Promise<void>;
};

export type SocialMediaModerationProcessDependencies = {
  signal?: AbortSignal;
  createResources?: (
    env: NodeJS.ProcessEnv,
  ) => Promise<SocialMediaModerationProcessResources>;
  runtime?: WorkerRuntimeDependencies;
};

type MediaOcrTextEnforcementConfig = Pick<
  ReturnType<typeof loadEnv>,
  | 'SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED'
  | 'MEDIA_CLASSIFIER_PROVIDER'
  | 'MEDIA_OCR_PROVIDER'
>;

export const shouldEnforceMediaOcrTextModeration = (
  config: MediaOcrTextEnforcementConfig,
): boolean =>
  config.SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED ||
  config.MEDIA_CLASSIFIER_PROVIDER === 'openai_compatible' ||
  config.MEDIA_OCR_PROVIDER === 'openai_compatible';

type SocialMediaModerationProcessErrorKind = 'invalid_arguments' | 'not_ready';

export class SocialMediaModerationProcessError extends Error {
  constructor(readonly kind: SocialMediaModerationProcessErrorKind) {
    super('Social media moderation worker could not start');
    this.name = 'SocialMediaModerationProcessError';
  }
}

const commandSchema = z
  .object({
    operation: z.enum(['process', 'recover']).default('process'),
    mode: z.enum(['once', 'continuous']).default('once'),
    batchSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(WORKER_RUNTIME_MAX_BATCH_SIZE)
      .default(DEFAULT_BATCH_SIZE),
    pollIntervalMs: z.coerce
      .number()
      .int()
      .min(WORKER_RUNTIME_MIN_POLL_INTERVAL_MS)
      .max(WORKER_RUNTIME_MAX_POLL_INTERVAL_MS)
      .default(DEFAULT_POLL_INTERVAL_MS),
    maxIterations: z.coerce
      .number()
      .int()
      .min(1)
      .max(WORKER_RUNTIME_MAX_ITERATIONS)
      .optional(),
  })
  .strict();

const readFlags = (args: string[]): Map<string, string> => {
  const flags = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!key?.startsWith('--') || !value || value.startsWith('--')) {
      throw new SocialMediaModerationProcessError('invalid_arguments');
    }
    const normalized = key.slice(2);
    if (flags.has(normalized)) {
      throw new SocialMediaModerationProcessError('invalid_arguments');
    }
    flags.set(normalized, value);
  }
  return flags;
};

const rejectUnknownFlags = (flags: Map<string, string>): void => {
  const allowed = new Set([
    'operation',
    'mode',
    'batch-size',
    'poll-interval-ms',
    'max-iterations',
  ]);
  for (const key of flags.keys()) {
    if (!allowed.has(key)) {
      throw new SocialMediaModerationProcessError('invalid_arguments');
    }
  }
};

export const parseSocialMediaModerationProcessArgs = (
  args: string[],
): SocialMediaModerationProcessCommand => {
  try {
    const flags = readFlags(args);
    rejectUnknownFlags(flags);
    const command = commandSchema.parse({
      operation: flags.get('operation'),
      mode: flags.get('mode'),
      batchSize: flags.get('batch-size'),
      pollIntervalMs: flags.get('poll-interval-ms'),
      maxIterations: flags.get('max-iterations'),
    });
    if (
      command.mode === 'once' &&
      (flags.has('poll-interval-ms') || flags.has('max-iterations'))
    ) {
      throw new SocialMediaModerationProcessError('invalid_arguments');
    }
    return {
      operation: command.operation,
      mode: command.mode,
      batchSize: command.batchSize,
      pollIntervalMs: command.pollIntervalMs,
      ...(command.maxIterations !== undefined
        ? { maxIterations: command.maxIterations }
        : {}),
    };
  } catch (error) {
    if (error instanceof SocialMediaModerationProcessError) throw error;
    throw new SocialMediaModerationProcessError('invalid_arguments');
  }
};

const createModerationProcessResources = async (
  env: NodeJS.ProcessEnv,
): Promise<SocialMediaModerationProcessResources> => {
  let config: ReturnType<typeof loadEnv>;
  let providers: ReturnType<typeof createProviderRuntime>;
  try {
    config = loadEnv(env);
    providers = createProviderRuntime(config);
  } catch {
    throw new SocialMediaModerationProcessError('not_ready');
  }
  const automatedModerationReady =
    providers.configurationSummary.mediaClassifier.ready &&
    providers.configurationSummary.ocr.ready;
  if (
    !providers.objectStorageProvider ||
    (!config.SOCIAL_MEDIA_MANUAL_REVIEW_ENABLED && !automatedModerationReady)
  ) {
    throw new SocialMediaModerationProcessError('not_ready');
  }

  const { db, pool } = createDatabase(config.DATABASE_URL);
  const contentProvider = createConfiguredContentModerationProvider(config);
  const textModerator = new ContentModerationOrchestrator(db, {
    enforcementEnabled: shouldEnforceMediaOcrTextModeration(config),
    maxAttempts: config.SOCIAL_CONTENT_MODERATION_MAX_ATTEMPTS,
    ...(contentProvider ? { provider: contentProvider } : {}),
  });
  const worker = createSocialMediaModerationWorker(
    db,
    providers.objectStorageProvider,
    providers.mediaClassifierProvider,
    providers.mediaOcrProvider,
    textModerator,
    {
      maxProviderAttempts: Math.min(
        config.MEDIA_CLASSIFIER_MAX_ATTEMPTS,
        config.MEDIA_OCR_MAX_ATTEMPTS,
      ),
      providerTimeoutMs: Math.min(
        config.MEDIA_CLASSIFIER_TIMEOUT_MS,
        config.MEDIA_OCR_TIMEOUT_MS,
      ),
    },
  );
  return {
    runOne: (operation) =>
      operation === 'process'
        ? worker.processReadyBatch(1)
        : worker.recoverExpiredProcessing(1),
    close: () => pool.end(),
  };
};

export const runSocialMediaModerationProcess = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  dependencies: SocialMediaModerationProcessDependencies = {},
): Promise<SocialMediaModerationProcessSummary> => {
  const command = parseSocialMediaModerationProcessArgs(args);
  const resources = await (
    dependencies.createResources ?? createModerationProcessResources
  )(env);
  try {
    const summary = await runWorkerLoop(
      ({ limit, signal }) =>
        runWorkerClaimBatch(() => resources.runOne(command.operation), {
          limit,
          signal,
        }),
      {
        mode: command.mode,
        batchSize: command.batchSize,
        pollIntervalMs: command.pollIntervalMs,
        ...(command.maxIterations !== undefined
          ? { maxIterations: command.maxIterations }
          : {}),
        ...(dependencies.signal ? { signal: dependencies.signal } : {}),
      },
      dependencies.runtime,
    );
    return {
      workerSchemaVersion: SOCIAL_MEDIA_MODERATION_PROCESS_SCHEMA_VERSION,
      worker: 'social_media_moderation',
      operation: command.operation,
      ...summary,
    };
  } finally {
    await resources.close();
  }
};

const writeJson = (stream: NodeJS.WriteStream, value: unknown): void => {
  stream.write(`${JSON.stringify(value)}\n`);
};

const main = async (): Promise<void> => {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  process.once('SIGINT', abort);
  process.once('SIGTERM', abort);
  try {
    const summary = await runSocialMediaModerationProcess(
      process.argv.slice(2),
      process.env,
      { signal: controller.signal },
    );
    writeJson(process.stdout, summary);
    process.exitCode = SOCIAL_MEDIA_MODERATION_PROCESS_EXIT_CODES.success;
  } catch (error) {
    const kind =
      error instanceof SocialMediaModerationProcessError
        ? error.kind
        : 'failed';
    writeJson(process.stderr, {
      workerSchemaVersion: SOCIAL_MEDIA_MODERATION_PROCESS_SCHEMA_VERSION,
      worker: 'social_media_moderation',
      status: 'failed',
      code: kind,
    });
    process.exitCode =
      kind === 'invalid_arguments'
        ? SOCIAL_MEDIA_MODERATION_PROCESS_EXIT_CODES.invalidArguments
        : kind === 'not_ready'
          ? SOCIAL_MEDIA_MODERATION_PROCESS_EXIT_CODES.notReady
          : SOCIAL_MEDIA_MODERATION_PROCESS_EXIT_CODES.failed;
  } finally {
    process.removeListener('SIGINT', abort);
    process.removeListener('SIGTERM', abort);
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
