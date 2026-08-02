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
import {
  decodeHeicImage,
  SocialMediaImageValidator,
} from '../modules/social-media/index.js';
import { createSocialMediaUploadService } from '../services/social-media-upload/index.js';

const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_POLL_INTERVAL_MS = 5_000;

export const SOCIAL_MEDIA_UPLOAD_EXPIRY_SCHEMA_VERSION = 1 as const;
export const SOCIAL_MEDIA_UPLOAD_EXPIRY_EXIT_CODES = {
  success: 0,
  invalidArguments: 64,
  notReady: 69,
  failed: 70,
} as const;

export type SocialMediaUploadExpiryCommand = {
  mode: WorkerRuntimeMode;
  batchSize: number;
  pollIntervalMs: number;
  maxIterations?: number;
};

export type SocialMediaUploadExpirySummary = WorkerRuntimeSummary & {
  workerSchemaVersion: typeof SOCIAL_MEDIA_UPLOAD_EXPIRY_SCHEMA_VERSION;
  worker: 'social_media_upload_expiry';
};

export type SocialMediaUploadExpiryResources = {
  runOne(): Promise<number>;
  close(): Promise<void>;
};

export type SocialMediaUploadExpiryDependencies = {
  signal?: AbortSignal;
  createResources?: (
    env: NodeJS.ProcessEnv,
  ) => Promise<SocialMediaUploadExpiryResources>;
  runtime?: WorkerRuntimeDependencies;
};

type SocialMediaUploadExpiryErrorKind = 'invalid_arguments' | 'not_ready';

export class SocialMediaUploadExpiryError extends Error {
  constructor(readonly kind: SocialMediaUploadExpiryErrorKind) {
    super('Social media upload expiry worker could not start');
    this.name = 'SocialMediaUploadExpiryError';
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
      throw new SocialMediaUploadExpiryError('invalid_arguments');
    }
    const normalized = key.slice(2);
    if (flags.has(normalized)) {
      throw new SocialMediaUploadExpiryError('invalid_arguments');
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
      throw new SocialMediaUploadExpiryError('invalid_arguments');
    }
  }
};

export const parseSocialMediaUploadExpiryArgs = (
  args: string[],
): SocialMediaUploadExpiryCommand => {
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
      throw new SocialMediaUploadExpiryError('invalid_arguments');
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
    if (error instanceof SocialMediaUploadExpiryError) throw error;
    throw new SocialMediaUploadExpiryError('invalid_arguments');
  }
};

const createUploadExpiryResources = async (
  env: NodeJS.ProcessEnv,
): Promise<SocialMediaUploadExpiryResources> => {
  let config: ReturnType<typeof loadEnv>;
  let providers: ReturnType<typeof createProviderRuntime>;
  try {
    config = loadEnv(env);
    providers = createProviderRuntime(config);
  } catch {
    throw new SocialMediaUploadExpiryError('not_ready');
  }
  if (!providers.objectStorageProvider) {
    throw new SocialMediaUploadExpiryError('not_ready');
  }

  const { db, pool } = createDatabase(config.DATABASE_URL);
  try {
    const service = createSocialMediaUploadService(
      db,
      providers.objectStorageProvider,
      new SocialMediaImageValidator(decodeHeicImage),
      false,
      providers.mediaDeliveryProvider,
    );
    return {
      runOne: () => service.expireStaleUploads(1),
      close: () => pool.end(),
    };
  } catch (error) {
    await pool.end().catch(() => undefined);
    throw error;
  }
};

export const runSocialMediaUploadExpiry = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  dependencies: SocialMediaUploadExpiryDependencies = {},
): Promise<SocialMediaUploadExpirySummary> => {
  const command = parseSocialMediaUploadExpiryArgs(args);
  const resources = await (
    dependencies.createResources ?? createUploadExpiryResources
  )(env);
  try {
    const summary = await runWorkerLoop(
      ({ limit, signal }) =>
        runWorkerClaimBatch(resources.runOne, { limit, signal }),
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
      workerSchemaVersion: SOCIAL_MEDIA_UPLOAD_EXPIRY_SCHEMA_VERSION,
      worker: 'social_media_upload_expiry',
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
    const summary = await runSocialMediaUploadExpiry(
      process.argv.slice(2),
      process.env,
      { signal: controller.signal },
    );
    writeJson(process.stdout, summary);
    process.exitCode = SOCIAL_MEDIA_UPLOAD_EXPIRY_EXIT_CODES.success;
  } catch (error) {
    const kind =
      error instanceof SocialMediaUploadExpiryError ? error.kind : 'failed';
    writeJson(process.stderr, {
      workerSchemaVersion: SOCIAL_MEDIA_UPLOAD_EXPIRY_SCHEMA_VERSION,
      worker: 'social_media_upload_expiry',
      status: 'failed',
      code: kind,
    });
    process.exitCode =
      kind === 'invalid_arguments'
        ? SOCIAL_MEDIA_UPLOAD_EXPIRY_EXIT_CODES.invalidArguments
        : kind === 'not_ready'
          ? SOCIAL_MEDIA_UPLOAD_EXPIRY_EXIT_CODES.notReady
          : SOCIAL_MEDIA_UPLOAD_EXPIRY_EXIT_CODES.failed;
  } finally {
    process.removeListener('SIGINT', abort);
    process.removeListener('SIGTERM', abort);
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
