import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { loadEnv } from '../config/env.js';
import { readPushDeliveryConfig } from '../config/push-delivery-env.js';
import { createDatabase } from '../db/client.js';
import { createPushDeliveryWorker } from '../services/push-delivery/index.js';
import { createConfiguredPushTransports } from '../services/push-delivery/configured-transports.js';

const DEFAULT_BATCH_SIZE = 25;
const MAX_BATCH_SIZE = 100;

export const PUSH_DELIVERY_PROCESS_SCHEMA_VERSION = 1 as const;
export const PUSH_DELIVERY_PROCESS_EXIT_CODES = {
  success: 0,
  invalidArguments: 64,
  notReady: 69,
  failed: 70,
} as const;

export type PushDeliveryProcessCommand = {
  batchSize: number;
};

export type PushDeliveryProcessSummary = {
  workerSchemaVersion: typeof PUSH_DELIVERY_PROCESS_SCHEMA_VERSION;
  worker: 'push_delivery';
  candidates: number;
  claimed: number;
  finalized: number;
  stale: number;
};

export type PushDeliveryProcessResources = {
  runOnce(limit: number): Promise<{
    candidates: number;
    claimed: number;
    finalized: number;
    stale: number;
  }>;
  close(): Promise<void>;
};

export type PushDeliveryProcessDependencies = {
  createResources?: (
    env: NodeJS.ProcessEnv,
  ) => Promise<PushDeliveryProcessResources>;
};

type PushDeliveryProcessErrorKind = 'invalid_arguments' | 'not_ready';

export class PushDeliveryProcessError extends Error {
  constructor(readonly kind: PushDeliveryProcessErrorKind) {
    super('Push delivery worker could not start');
    this.name = 'PushDeliveryProcessError';
  }
}

const commandSchema = z.object({
  batchSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_BATCH_SIZE)
    .default(DEFAULT_BATCH_SIZE),
});

export const parsePushDeliveryProcessArgs = (
  args: string[],
): PushDeliveryProcessCommand => {
  try {
    if (args.length === 0) return { batchSize: DEFAULT_BATCH_SIZE };
    if (args.length !== 2 || args[0] !== '--batch-size' || !args[1]) {
      throw new PushDeliveryProcessError('invalid_arguments');
    }
    return commandSchema.parse({ batchSize: args[1] });
  } catch (error) {
    if (error instanceof PushDeliveryProcessError) throw error;
    throw new PushDeliveryProcessError('invalid_arguments');
  }
};

const createDeliveryResources = async (
  env: NodeJS.ProcessEnv,
): Promise<PushDeliveryProcessResources> => {
  let appConfig: ReturnType<typeof loadEnv>;
  let pushConfig: ReturnType<typeof readPushDeliveryConfig>;
  try {
    appConfig = loadEnv(env);
    pushConfig = readPushDeliveryConfig(env);
  } catch {
    throw new PushDeliveryProcessError('not_ready');
  }

  const transports = createConfiguredPushTransports(pushConfig);
  if (transports.size === 0) {
    throw new PushDeliveryProcessError('not_ready');
  }

  const { db, pool } = createDatabase(appConfig.DATABASE_URL);
  try {
    const worker = createPushDeliveryWorker(db, transports, {
      ...(pushConfig.registrationLeaseMs === undefined
        ? {}
        : { registrationLeaseMs: pushConfig.registrationLeaseMs }),
    });
    return {
      runOnce: (limit) => worker.runOnce(limit),
      close: () => pool.end(),
    };
  } catch (error) {
    await pool.end().catch(() => undefined);
    throw error;
  }
};

export const runPushDeliveryProcess = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  dependencies: PushDeliveryProcessDependencies = {},
): Promise<PushDeliveryProcessSummary> => {
  const command = parsePushDeliveryProcessArgs(args);
  const resources = await (
    dependencies.createResources ?? createDeliveryResources
  )(env);
  try {
    const result = await resources.runOnce(command.batchSize);
    return {
      workerSchemaVersion: PUSH_DELIVERY_PROCESS_SCHEMA_VERSION,
      worker: 'push_delivery',
      ...result,
    };
  } finally {
    await resources.close();
  }
};

const writeJson = (stream: NodeJS.WriteStream, value: unknown): void => {
  stream.write(`${JSON.stringify(value)}\n`);
};

const main = async (): Promise<void> => {
  try {
    const summary = await runPushDeliveryProcess(process.argv.slice(2));
    writeJson(process.stdout, summary);
    process.exitCode = PUSH_DELIVERY_PROCESS_EXIT_CODES.success;
  } catch (error) {
    const kind =
      error instanceof PushDeliveryProcessError ? error.kind : 'failed';
    writeJson(process.stderr, {
      workerSchemaVersion: PUSH_DELIVERY_PROCESS_SCHEMA_VERSION,
      worker: 'push_delivery',
      status: 'failed',
      code: kind,
    });
    process.exitCode =
      kind === 'invalid_arguments'
        ? PUSH_DELIVERY_PROCESS_EXIT_CODES.invalidArguments
        : kind === 'not_ready'
          ? PUSH_DELIVERY_PROCESS_EXIT_CODES.notReady
          : PUSH_DELIVERY_PROCESS_EXIT_CODES.failed;
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
