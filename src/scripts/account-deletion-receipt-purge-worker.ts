import { pathToFileURL } from 'node:url';

import { z } from 'zod';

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
import { createAccountDeletionReceiptPurgeService } from '../services/auth/index.js';

const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_POLL_INTERVAL_MS = 60_000;

export const ACCOUNT_DELETION_RECEIPT_PURGE_SCHEMA_VERSION = 1 as const;
export const ACCOUNT_DELETION_RECEIPT_PURGE_EXIT_CODES = {
  success: 0,
  invalidArguments: 64,
  notReady: 69,
  failed: 70,
} as const;

export type AccountDeletionReceiptPurgeCommand = {
  mode: WorkerRuntimeMode;
  batchSize: number;
  pollIntervalMs: number;
  maxIterations?: number;
};

export type AccountDeletionReceiptPurgeSummary = WorkerRuntimeSummary & {
  workerSchemaVersion: typeof ACCOUNT_DELETION_RECEIPT_PURGE_SCHEMA_VERSION;
  worker: 'account_deletion_receipt_purge';
};

export type AccountDeletionReceiptPurgeResources = {
  runOne(): Promise<number>;
  close(): Promise<void>;
};

export type AccountDeletionReceiptPurgeDependencies = {
  signal?: AbortSignal;
  createResources?: (
    env: NodeJS.ProcessEnv,
  ) => Promise<AccountDeletionReceiptPurgeResources>;
  runtime?: WorkerRuntimeDependencies;
};

type AccountDeletionReceiptPurgeErrorKind =
  | 'invalid_arguments'
  | 'not_ready';

export class AccountDeletionReceiptPurgeError extends Error {
  constructor(readonly kind: AccountDeletionReceiptPurgeErrorKind) {
    super('Account deletion receipt purge worker could not start');
    this.name = 'AccountDeletionReceiptPurgeError';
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
      throw new AccountDeletionReceiptPurgeError('invalid_arguments');
    }
    const normalized = key.slice(2);
    if (flags.has(normalized)) {
      throw new AccountDeletionReceiptPurgeError('invalid_arguments');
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
      throw new AccountDeletionReceiptPurgeError('invalid_arguments');
    }
  }
};

export const parseAccountDeletionReceiptPurgeArgs = (
  args: string[],
): AccountDeletionReceiptPurgeCommand => {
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
      throw new AccountDeletionReceiptPurgeError('invalid_arguments');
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
    if (error instanceof AccountDeletionReceiptPurgeError) throw error;
    throw new AccountDeletionReceiptPurgeError('invalid_arguments');
  }
};

const createPurgeResources = async (
  env: NodeJS.ProcessEnv,
): Promise<AccountDeletionReceiptPurgeResources> => {
  let config: ReturnType<typeof loadEnv>;
  try {
    config = loadEnv(env);
  } catch {
    throw new AccountDeletionReceiptPurgeError('not_ready');
  }

  const { db, pool } = createDatabase(config.DATABASE_URL);
  try {
    const service = createAccountDeletionReceiptPurgeService(db);
    return {
      runOne: () => service.purgeExpired(1),
      close: () => pool.end(),
    };
  } catch (error) {
    await pool.end().catch(() => undefined);
    throw error;
  }
};

export const runAccountDeletionReceiptPurge = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  dependencies: AccountDeletionReceiptPurgeDependencies = {},
): Promise<AccountDeletionReceiptPurgeSummary> => {
  const command = parseAccountDeletionReceiptPurgeArgs(args);
  const resources = await (
    dependencies.createResources ?? createPurgeResources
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
      workerSchemaVersion: ACCOUNT_DELETION_RECEIPT_PURGE_SCHEMA_VERSION,
      worker: 'account_deletion_receipt_purge',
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
    const summary = await runAccountDeletionReceiptPurge(
      process.argv.slice(2),
      process.env,
      { signal: controller.signal },
    );
    writeJson(process.stdout, summary);
    process.exitCode = ACCOUNT_DELETION_RECEIPT_PURGE_EXIT_CODES.success;
  } catch (error) {
    const kind =
      error instanceof AccountDeletionReceiptPurgeError
        ? error.kind
        : 'failed';
    writeJson(process.stderr, {
      workerSchemaVersion: ACCOUNT_DELETION_RECEIPT_PURGE_SCHEMA_VERSION,
      worker: 'account_deletion_receipt_purge',
      status: 'failed',
      code: kind,
    });
    process.exitCode =
      kind === 'invalid_arguments'
        ? ACCOUNT_DELETION_RECEIPT_PURGE_EXIT_CODES.invalidArguments
        : kind === 'not_ready'
          ? ACCOUNT_DELETION_RECEIPT_PURGE_EXIT_CODES.notReady
          : ACCOUNT_DELETION_RECEIPT_PURGE_EXIT_CODES.failed;
  } finally {
    process.removeListener('SIGINT', abort);
    process.removeListener('SIGTERM', abort);
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
