import { setTimeout as sleep } from 'node:timers/promises';

export const WORKER_RUNTIME_SCHEMA_VERSION = 1 as const;
export const WORKER_RUNTIME_MAX_BATCH_SIZE = 100 as const;
export const WORKER_RUNTIME_MAX_ITERATIONS = 1_000_000 as const;
export const WORKER_RUNTIME_MIN_POLL_INTERVAL_MS = 250 as const;
export const WORKER_RUNTIME_MAX_POLL_INTERVAL_MS = 60_000 as const;

export type WorkerRuntimeMode = 'once' | 'continuous';
export type WorkerRuntimeStopReason =
  | 'once_completed'
  | 'signal'
  | 'max_iterations';

export type WorkerRuntimeOptions = {
  mode: WorkerRuntimeMode;
  batchSize: number;
  pollIntervalMs: number;
  maxIterations?: number;
  signal?: AbortSignal;
};

export type WorkerRuntimeTaskInput = {
  limit: number;
  signal: AbortSignal;
};

export type WorkerRuntimeTask = (
  input: WorkerRuntimeTaskInput,
) => Promise<number>;

export type WorkerRuntimeSummary = {
  schemaVersion: typeof WORKER_RUNTIME_SCHEMA_VERSION;
  mode: WorkerRuntimeMode;
  stopReason: WorkerRuntimeStopReason;
  iterations: number;
  processed: number;
  idleIterations: number;
  durationMs: number;
};

export type WorkerRuntimeDependencies = {
  now?: () => number;
  wait?: (delayMs: number, signal: AbortSignal) => Promise<void>;
};

const validateInteger = (
  value: number,
  minimum: number,
  maximum: number,
  label: string,
): void => {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${label} is outside bounded limits`);
  }
};

export const validateWorkerRuntimeOptions = (
  options: WorkerRuntimeOptions,
): void => {
  validateInteger(
    options.batchSize,
    1,
    WORKER_RUNTIME_MAX_BATCH_SIZE,
    'Worker batch size',
  );
  validateInteger(
    options.pollIntervalMs,
    WORKER_RUNTIME_MIN_POLL_INTERVAL_MS,
    WORKER_RUNTIME_MAX_POLL_INTERVAL_MS,
    'Worker poll interval',
  );
  if (options.mode === 'once' && options.maxIterations !== undefined) {
    throw new Error('One-shot worker cannot define maximum iterations');
  }
  if (options.maxIterations !== undefined) {
    validateInteger(
      options.maxIterations,
      1,
      WORKER_RUNTIME_MAX_ITERATIONS,
      'Worker maximum iterations',
    );
  }
};

const waitWithAbort = async (
  delayMs: number,
  signal: AbortSignal,
): Promise<void> => {
  await sleep(delayMs, undefined, { signal });
};

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && error.name === 'AbortError';

const createSummary = (input: {
  mode: WorkerRuntimeMode;
  stopReason: WorkerRuntimeStopReason;
  iterations: number;
  processed: number;
  idleIterations: number;
  startedAt: number;
  endedAt: number;
}): WorkerRuntimeSummary => ({
  schemaVersion: WORKER_RUNTIME_SCHEMA_VERSION,
  mode: input.mode,
  stopReason: input.stopReason,
  iterations: input.iterations,
  processed: input.processed,
  idleIterations: input.idleIterations,
  durationMs: Math.max(0, Math.round(input.endedAt - input.startedAt)),
});

export const runWorkerLoop = async (
  task: WorkerRuntimeTask,
  options: WorkerRuntimeOptions,
  dependencies: WorkerRuntimeDependencies = {},
): Promise<WorkerRuntimeSummary> => {
  validateWorkerRuntimeOptions(options);
  const now = dependencies.now ?? Date.now;
  const wait = dependencies.wait ?? waitWithAbort;
  const controller = new AbortController();
  const externalSignal = options.signal;
  const abortFromExternal = (): void => controller.abort();
  if (externalSignal?.aborted) controller.abort();
  externalSignal?.addEventListener('abort', abortFromExternal, { once: true });

  const startedAt = now();
  let iterations = 0;
  let processed = 0;
  let idleIterations = 0;
  let stopReason: WorkerRuntimeStopReason =
    options.mode === 'once' ? 'once_completed' : 'signal';

  try {
    while (!controller.signal.aborted) {
      const count = await task({
        limit: options.batchSize,
        signal: controller.signal,
      });
      if (
        !Number.isInteger(count) ||
        count < 0 ||
        count > options.batchSize
      ) {
        throw new Error('Worker task returned an invalid processed count');
      }
      iterations += 1;
      processed += count;
      if (count === 0) idleIterations += 1;

      if (options.mode === 'once') {
        stopReason = 'once_completed';
        break;
      }
      if (
        options.maxIterations !== undefined &&
        iterations >= options.maxIterations
      ) {
        stopReason = 'max_iterations';
        break;
      }
      if (count > 0) continue;

      try {
        await wait(options.pollIntervalMs, controller.signal);
      } catch (error) {
        if (controller.signal.aborted && isAbortError(error)) {
          stopReason = 'signal';
          break;
        }
        throw error;
      }
    }
    if (controller.signal.aborted) stopReason = 'signal';
    return createSummary({
      mode: options.mode,
      stopReason,
      iterations,
      processed,
      idleIterations,
      startedAt,
      endedAt: now(),
    });
  } finally {
    externalSignal?.removeEventListener('abort', abortFromExternal);
  }
};
