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
import { createSocialMediaDeliveryWorker } from '../services/social-media-delivery/index.js';

const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_POLL_INTERVAL_MS = 5_000;

export const SOCIAL_MEDIA_DELIVERY_PROCESS_SCHEMA_VERSION = 1 as const;
export const SOCIAL_MEDIA_DELIVERY_PROCESS_EXIT_CODES = {
  success: 0,
  invalidArguments: 64,
  notReady: 69,
  failed: 70,
} as const;

export type SocialMediaDeliveryOperation = 'process' | 'recover';

export type SocialMediaDeliveryProcessCommand = {
  operation: SocialMediaDeliveryOperation;
  mode: WorkerRuntimeMode;
  batchSize: number;
  pollIntervalMs: number;
  maxIterations?: number;
};

export type SocialMediaDeliveryProcessSummary = WorkerRuntimeSummary & {
  workerSchemaVersion: typeof SOCIAL_MEDIA_DELIVERY_PROCESS_SCHEMA_VERSION;
  worker: 'social_media_delivery';
  operation: SocialMediaDeliveryOperation;
};

export type SocialMediaDeliveryProcessResources = {
  runOne(operation: SocialMediaDeliveryOperation): Promise<number>;
  close(): Promise<void>;
};

export type SocialMediaDeliveryProcessDependencies = {
  signal?: AbortSignal;
  createResources?: (
    env: NodeJS.ProcessEnv,
  ) => Promise<SocialMediaDeliveryProcessResources>;
  runtime?: WorkerRuntimeDependencies;
};

type SocialMediaDeliveryProcessErrorKind =
  | 'invalid_arguments'
  | 'not_ready';

export class SocialMediaDeliveryProcessError extends Error {
  constructor(readonly kind: SocialMediaDeliveryProcessErrorKind) {
    super('Social media delivery worker could not start');
    this.name = 'SocialMediaDeliveryProcessError';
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
      throw new SocialMediaDeliveryProcessError('invalid_arguments');
    }
    const normalized = key.slice(2);
    if (flags.has(normalized)) {
      throw new SocialMediaDeliveryProcessError('invalid_arguments');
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
      throw new SocialMediaDeliveryProcessError('invalid_arguments');
    }
  }
};

export const parseSocialMediaDeliveryProcessArgs = (
  args: string[],
): SocialMediaDeliveryProcessCommand => {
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
      throw new SocialMediaDeliveryProcessError('invalid_arguments');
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
    if (error instanceof SocialMediaDeliveryProcessError) throw error;
    throw new SocialMediaDeliveryProcessError('invalid_arguments');
  }
};

const createDeliveryProcessResources = async (
  env: NodeJS.ProcessEnv,
): Promise<SocialMediaDeliveryProcessResources> => {
  let config: ReturnType<typeof loadEnv>;
  let providers: ReturnType<typeof createProviderRuntime>;
  try {
    config = loadEnv(env);
    providers = createProviderRuntime(config);
  } catch {
    throw new SocialMediaDeliveryProcessError('not_ready');
  }
  if (!providers.objectStorageProvider || !providers.mediaDeliveryProvider) {
    throw new SocialMediaDeliveryProcessError('not_ready');
  }

  const { db, pool } = createDatabase(config.DATABASE_URL);
  const worker = createSocialMediaDeliveryWorker(
    db,
    providers.objectStorageProvider,
    providers.mediaDeliveryProvider,
  );
  return {
    runOne: (operation) =>
      operation === 'process'
        ? worker.processReadyBatch(1)
        : worker.recoverExpiredProcessing(1),
    close: () => pool.end(),
  };
};

export const runSocialMediaDeliveryProcess = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  dependencies: SocialMediaDeliveryProcessDependencies = {},
): Promise<SocialMediaDeliveryProcessSummary> => {
  const command = parseSocialMediaDeliveryProcessArgs(args);
  const resources = await (
    dependencies.createResources ?? createDeliveryProcessResources
  )(env);
  try {
    const summary = await runWorkerLoop(
      ({ limit, signal }) =>
        runWorkerClaimBatch(
          () => resources.runOne(command.operation),
          { limit, signal },
        ),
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
      workerSchemaVersion: SOCIAL_MEDIA_DELIVERY_PROCESS_SCHEMA_VERSION,
      worker: 'social_media_delivery',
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
    const summary = await runSocialMediaDeliveryProcess(
      process.argv.slice(2),
      process.env,
      { signal: controller.signal },
    );
    writeJson(process.stdout, summary);
    process.exitCode = SOCIAL_MEDIA_DELIVERY_PROCESS_EXIT_CODES.success;
  } catch (error) {
    const kind =
      error instanceof SocialMediaDeliveryProcessError
        ? error.kind
        : 'failed';
    writeJson(process.stderr, {
      workerSchemaVersion: SOCIAL_MEDIA_DELIVERY_PROCESS_SCHEMA_VERSION,
      worker: 'social_media_delivery',
      status: 'failed',
      code: kind,
    });
    process.exitCode =
      kind === 'invalid_arguments'
        ? SOCIAL_MEDIA_DELIVERY_PROCESS_EXIT_CODES.invalidArguments
        : kind === 'not_ready'
          ? SOCIAL_MEDIA_DELIVERY_PROCESS_EXIT_CODES.notReady
          : SOCIAL_MEDIA_DELIVERY_PROCESS_EXIT_CODES.failed;
  } finally {
    process.removeListener('SIGINT', abort);
    process.removeListener('SIGTERM', abort);
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
