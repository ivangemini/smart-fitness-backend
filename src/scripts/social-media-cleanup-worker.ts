import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { createProviderRuntime } from '../app/provider-runtime.js';
import { loadEnv } from '../config/env.js';
import { createDatabase } from '../db/client.js';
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
import { SocialMediaCleanupOperationRepository } from '../repositories/social-media-cleanup-operation-repository.js';
import { SocialMediaCleanupRepository } from '../repositories/social-media-cleanup-repository.js';
import { SocialMediaCleanupService } from '../services/social-media-cleanup/index.js';

const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_POLL_INTERVAL_MS = 5_000;

export const SOCIAL_MEDIA_CLEANUP_WORKER_SCHEMA_VERSION = 1 as const;
export const SOCIAL_MEDIA_CLEANUP_WORKER_EXIT_CODES = {
  success: 0,
  invalidArguments: 64,
  notReady: 69,
  failed: 70,
} as const;

export type SocialMediaCleanupWorkerCommand = {
  mode: WorkerRuntimeMode;
  batchSize: number;
  pollIntervalMs: number;
  maxIterations?: number;
};

export type SocialMediaCleanupWorkerSummary = WorkerRuntimeSummary & {
  workerSchemaVersion: typeof SOCIAL_MEDIA_CLEANUP_WORKER_SCHEMA_VERSION;
  worker: 'social_media_cleanup';
};

export type SocialMediaCleanupWorkerResources = {
  runOne(): Promise<number>;
  close(): Promise<void>;
};

export type SocialMediaCleanupWorkerDependencies = {
  signal?: AbortSignal;
  createResources?: (
    env: NodeJS.ProcessEnv,
  ) => Promise<SocialMediaCleanupWorkerResources>;
  runtime?: WorkerRuntimeDependencies;
};

type SocialMediaCleanupWorkerErrorKind = 'invalid_arguments' | 'not_ready';

export class SocialMediaCleanupWorkerError extends Error {
  constructor(readonly kind: SocialMediaCleanupWorkerErrorKind) {
    super('Social media cleanup worker could not start');
    this.name = 'SocialMediaCleanupWorkerError';
  }
}

const commandSchema = z
  .object({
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
      throw new SocialMediaCleanupWorkerError('invalid_arguments');
    }
    const normalized = key.slice(2);
    if (flags.has(normalized)) {
      throw new SocialMediaCleanupWorkerError('invalid_arguments');
    }
    flags.set(normalized, value);
  }
  return flags;
};

const rejectUnknownFlags = (flags: Map<string, string>): void => {
  const allowed = new Set([
    'mode',
    'batch-size',
    'poll-interval-ms',
    'max-iterations',
  ]);
  for (const key of flags.keys()) {
    if (!allowed.has(key)) {
      throw new SocialMediaCleanupWorkerError('invalid_arguments');
    }
  }
};

export const parseSocialMediaCleanupWorkerArgs = (
  args: string[],
): SocialMediaCleanupWorkerCommand => {
  try {
    const flags = readFlags(args);
    rejectUnknownFlags(flags);
    const command = commandSchema.parse({
      mode: flags.get('mode'),
      batchSize: flags.get('batch-size'),
      pollIntervalMs: flags.get('poll-interval-ms'),
      maxIterations: flags.get('max-iterations'),
    });
    if (
      command.mode === 'once' &&
      (flags.has('poll-interval-ms') || flags.has('max-iterations'))
    ) {
      throw new SocialMediaCleanupWorkerError('invalid_arguments');
    }
    return {
      mode: command.mode,
      batchSize: command.batchSize,
      pollIntervalMs: command.pollIntervalMs,
      ...(command.maxIterations !== undefined
        ? { maxIterations: command.maxIterations }
        : {}),
    };
  } catch (error) {
    if (error instanceof SocialMediaCleanupWorkerError) throw error;
    throw new SocialMediaCleanupWorkerError('invalid_arguments');
  }
};

const createCleanupWorkerResources = async (
  env: NodeJS.ProcessEnv,
): Promise<SocialMediaCleanupWorkerResources> => {
  let config: ReturnType<typeof loadEnv>;
  let providerRuntime: ReturnType<typeof createProviderRuntime>;
  try {
    config = loadEnv(env);
    providerRuntime = createProviderRuntime(config);
  } catch {
    throw new SocialMediaCleanupWorkerError('not_ready');
  }
  if (
    !providerRuntime.objectStorageProvider ||
    !providerRuntime.mediaDeliveryProvider
  ) {
    throw new SocialMediaCleanupWorkerError('not_ready');
  }

  const { db, pool } = createDatabase(config.DATABASE_URL);
  const service = new SocialMediaCleanupService(
    new SocialMediaCleanupRepository(db),
    new SocialMediaCleanupOperationRepository(db),
    providerRuntime.objectStorageProvider,
    providerRuntime.mediaDeliveryProvider,
  );
  return {
    runOne: () => service.cleanupTerminalBatch(1),
    close: () => pool.end(),
  };
};

export const runSocialMediaCleanupWorker = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  dependencies: SocialMediaCleanupWorkerDependencies = {},
): Promise<SocialMediaCleanupWorkerSummary> => {
  const command = parseSocialMediaCleanupWorkerArgs(args);
  const resources = await (
    dependencies.createResources ?? createCleanupWorkerResources
  )(env);
  try {
    const summary = await runWorkerLoop(
      ({ limit, signal }) =>
        runWorkerClaimBatch(() => resources.runOne(), { limit, signal }),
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
      workerSchemaVersion: SOCIAL_MEDIA_CLEANUP_WORKER_SCHEMA_VERSION,
      worker: 'social_media_cleanup',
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
    const summary = await runSocialMediaCleanupWorker(
      process.argv.slice(2),
      process.env,
      { signal: controller.signal },
    );
    writeJson(process.stdout, summary);
    process.exitCode = SOCIAL_MEDIA_CLEANUP_WORKER_EXIT_CODES.success;
  } catch (error) {
    const kind =
      error instanceof SocialMediaCleanupWorkerError ? error.kind : 'failed';
    writeJson(process.stderr, {
      workerSchemaVersion: SOCIAL_MEDIA_CLEANUP_WORKER_SCHEMA_VERSION,
      worker: 'social_media_cleanup',
      status: 'failed',
      code: kind,
    });
    process.exitCode =
      kind === 'invalid_arguments'
        ? SOCIAL_MEDIA_CLEANUP_WORKER_EXIT_CODES.invalidArguments
        : kind === 'not_ready'
          ? SOCIAL_MEDIA_CLEANUP_WORKER_EXIT_CODES.notReady
          : SOCIAL_MEDIA_CLEANUP_WORKER_EXIT_CODES.failed;
  } finally {
    process.removeListener('SIGINT', abort);
    process.removeListener('SIGTERM', abort);
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
