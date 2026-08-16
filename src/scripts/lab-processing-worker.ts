import { pathToFileURL } from 'node:url';

import { readLabProcessingConfig } from '../config/labs-processing-env.js';
import { loadEnv } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import { createConfiguredLabExtractionProvider } from '../app/lab-extraction-runtime.js';
import { createLabProcessingRuntime } from '../app/lab-processing-runtime.js';
import { createProviderRuntime } from '../app/provider-runtime.js';

export const LAB_PROCESSING_PROCESS_SCHEMA_VERSION = 1 as const;
export const LAB_PROCESSING_PROCESS_EXIT_CODES = {
  success: 0,
  notReady: 69,
  failed: 70,
} as const;

export type LabProcessingProcessSummary = {
  workerSchemaVersion: typeof LAB_PROCESSING_PROCESS_SCHEMA_VERSION;
  worker: 'labs_processing';
  processed: boolean;
  status?: 'succeeded' | 'failed';
};

export type LabProcessingProcessResources = {
  runOnce(): Promise<
    { processed: false } | { processed: true; status: 'succeeded' | 'failed' }
  >;
  close(): Promise<void>;
};

export type LabProcessingProcessDependencies = {
  createResources?: (
    env: NodeJS.ProcessEnv,
  ) => Promise<LabProcessingProcessResources>;
};

export class LabProcessingProcessError extends Error {
  constructor(readonly kind: 'not_ready') {
    super('Labs processing worker could not start');
    this.name = 'LabProcessingProcessError';
  }
}

const createResources = async (
  env: NodeJS.ProcessEnv,
): Promise<LabProcessingProcessResources> => {
  let appConfig: ReturnType<typeof loadEnv>;
  let processingConfig: ReturnType<typeof readLabProcessingConfig>;
  try {
    appConfig = loadEnv(env);
    processingConfig = readLabProcessingConfig(env);
  } catch {
    throw new LabProcessingProcessError('not_ready');
  }

  if (!processingConfig.LAB_PROCESSING_ENABLED) {
    throw new LabProcessingProcessError('not_ready');
  }

  const providerRuntime = createProviderRuntime(appConfig);
  const extractionProvider = createConfiguredLabExtractionProvider({
    config: processingConfig,
  });
  if (!providerRuntime.objectStorageProvider || !extractionProvider) {
    throw new LabProcessingProcessError('not_ready');
  }

  const { db, pool } = createDatabase(appConfig.DATABASE_URL);
  try {
    const runtime = createLabProcessingRuntime({
      db,
      objectStorageProvider: providerRuntime.objectStorageProvider,
      extractionProvider,
    });
    if (!runtime.available) {
      throw new LabProcessingProcessError('not_ready');
    }
    return {
      async runOnce() {
        const result = await runtime.runOnce();
        return result.processed
          ? { processed: true, status: result.status }
          : { processed: false };
      },
      close: () => pool.end(),
    };
  } catch (error) {
    await pool.end().catch(() => undefined);
    throw error;
  }
};

export const runLabProcessingProcess = async (
  env: NodeJS.ProcessEnv = process.env,
  dependencies: LabProcessingProcessDependencies = {},
): Promise<LabProcessingProcessSummary> => {
  const resources = await (dependencies.createResources ?? createResources)(
    env,
  );
  try {
    const result = await resources.runOnce();
    return {
      workerSchemaVersion: LAB_PROCESSING_PROCESS_SCHEMA_VERSION,
      worker: 'labs_processing',
      processed: result.processed,
      ...(result.processed ? { status: result.status } : {}),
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
    writeJson(process.stdout, await runLabProcessingProcess());
    process.exitCode = LAB_PROCESSING_PROCESS_EXIT_CODES.success;
  } catch (error) {
    const kind =
      error instanceof LabProcessingProcessError ? error.kind : 'failed';
    writeJson(process.stderr, {
      workerSchemaVersion: LAB_PROCESSING_PROCESS_SCHEMA_VERSION,
      worker: 'labs_processing',
      status: 'failed',
      code: kind,
    });
    process.exitCode =
      kind === 'not_ready'
        ? LAB_PROCESSING_PROCESS_EXIT_CODES.notReady
        : LAB_PROCESSING_PROCESS_EXIT_CODES.failed;
  }
};

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main();
}
