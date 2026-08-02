import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { createProviderRuntime } from '../app/provider-runtime.js';
import { loadEnv, type AppConfig } from '../config/env.js';
import { createDatabase, type Database } from '../db/client.js';
import {
  createSocialMediaCleanupService,
  runSocialMediaCleanupOneShot,
  SOCIAL_MEDIA_CLEANUP_RUN_MAX_LIMIT,
  type SocialMediaCleanupBatch,
  type SocialMediaCleanupRunResult,
} from '../services/social-media-cleanup/index.js';

const commandSchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(SOCIAL_MEDIA_CLEANUP_RUN_MAX_LIMIT)
      .default(25),
  })
  .strict();

export const SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES = {
  completed: 0,
  failed: 1,
  interrupted: 2,
  invalidArguments: 64,
} as const;

export type SocialMediaCleanupCliCommand = z.infer<typeof commandSchema>;

export type SocialMediaCleanupCliRuntime = {
  service: SocialMediaCleanupBatch;
  close(): Promise<void>;
};

export type SocialMediaCleanupCliDependencies = {
  createRuntime?: (
    config: AppConfig,
  ) => Promise<SocialMediaCleanupCliRuntime> | SocialMediaCleanupCliRuntime;
};

export type SocialMediaCleanupCliExecution = {
  exitCode: number;
  result?: SocialMediaCleanupRunResult;
  error?: { code: 'INVALID_ARGUMENTS' | 'WORKER_FAILED' };
};

const readFlags = (args: string[]): Map<string, string> => {
  const flags = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!key?.startsWith('--') || !value || value.startsWith('--')) {
      throw new Error('Every cleanup option requires one value');
    }
    const normalizedKey = key.slice(2);
    if (normalizedKey !== 'limit') {
      throw new Error('Unknown cleanup option');
    }
    if (flags.has(normalizedKey)) {
      throw new Error('Duplicate cleanup option');
    }
    flags.set(normalizedKey, value);
  }
  return flags;
};

export const parseSocialMediaCleanupCliArgs = (
  args: string[],
): SocialMediaCleanupCliCommand => {
  const flags = readFlags(args);
  return commandSchema.parse({ limit: flags.get('limit') });
};

const createDefaultRuntime = (config: AppConfig): SocialMediaCleanupCliRuntime => {
  const { db, pool } = createDatabase(config.DATABASE_URL);
  const providers = createProviderRuntime(config);
  return {
    service: createSocialMediaCleanupService(
      db,
      providers.objectStorageProvider,
      providers.mediaDeliveryProvider,
    ),
    close: () => pool.end(),
  };
};

export const createSocialMediaCleanupRuntimeForDatabase = (
  config: AppConfig,
  db: Database,
): SocialMediaCleanupCliRuntime => {
  const providers = createProviderRuntime(config);
  return {
    service: createSocialMediaCleanupService(
      db,
      providers.objectStorageProvider,
      providers.mediaDeliveryProvider,
    ),
    async close() {},
  };
};

export const executeSocialMediaCleanupCli = async (
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  signal?: AbortSignal,
  dependencies: SocialMediaCleanupCliDependencies = {},
): Promise<SocialMediaCleanupCliExecution> => {
  let command: SocialMediaCleanupCliCommand;
  let config: AppConfig;
  try {
    command = parseSocialMediaCleanupCliArgs(args);
    config = loadEnv(env);
  } catch {
    return {
      exitCode: SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES.invalidArguments,
      error: { code: 'INVALID_ARGUMENTS' },
    };
  }

  let runtime: SocialMediaCleanupCliRuntime | undefined;
  try {
    runtime = await (dependencies.createRuntime ?? createDefaultRuntime)(config);
    const result = await runSocialMediaCleanupOneShot(runtime.service, {
      limit: command.limit,
      ...(signal ? { signal } : {}),
    });
    return {
      exitCode:
        result.outcome === 'interrupted'
          ? SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES.interrupted
          : SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES.completed,
      result,
    };
  } catch {
    return {
      exitCode: SOCIAL_MEDIA_CLEANUP_CLI_EXIT_CODES.failed,
      error: { code: 'WORKER_FAILED' },
    };
  } finally {
    await runtime?.close().catch(() => undefined);
  }
};

const main = async (): Promise<void> => {
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  try {
    const execution = await executeSocialMediaCleanupCli(
      process.argv.slice(2),
      process.env,
      controller.signal,
    );
    const stream = execution.error ? process.stderr : process.stdout;
    stream.write(`${JSON.stringify(execution.error ?? execution.result)}\n`);
    process.exitCode = execution.exitCode;
  } finally {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', interrupt);
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
