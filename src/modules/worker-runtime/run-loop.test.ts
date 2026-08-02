import { describe, expect, it, vi } from 'vitest';

import {
  runWorkerLoop,
  validateWorkerRuntimeOptions,
  WORKER_RUNTIME_MAX_BATCH_SIZE,
  WORKER_RUNTIME_MIN_POLL_INTERVAL_MS,
} from './run-loop.js';

describe('bounded worker process loop', () => {
  it('runs exactly one bounded batch in one-shot mode', async () => {
    const task = vi.fn(async ({ limit, signal }) => {
      expect(limit).toBe(25);
      expect(signal.aborted).toBe(false);
      return 7;
    });
    const times = [1_000, 1_125];

    const summary = await runWorkerLoop(
      task,
      {
        mode: 'once',
        batchSize: 25,
        pollIntervalMs: 1_000,
      },
      { now: () => times.shift() ?? 1_125 },
    );

    expect(task).toHaveBeenCalledTimes(1);
    expect(summary).toEqual({
      schemaVersion: 1,
      mode: 'once',
      stopReason: 'once_completed',
      iterations: 1,
      processed: 7,
      idleIterations: 0,
      durationMs: 125,
    });
  });

  it('continues immediately after work and stops at the bounded iteration cap', async () => {
    const counts = [2, 1, 0];
    const wait = vi.fn(async () => undefined);

    const summary = await runWorkerLoop(
      async () => counts.shift() ?? 0,
      {
        mode: 'continuous',
        batchSize: 10,
        pollIntervalMs: 1_000,
        maxIterations: 3,
      },
      { now: () => 10, wait },
    );

    expect(summary).toMatchObject({
      stopReason: 'max_iterations',
      iterations: 3,
      processed: 3,
      idleIterations: 1,
    });
    expect(wait).not.toHaveBeenCalled();
  });

  it('waits only after an idle iteration and stops cleanly on abort', async () => {
    const controller = new AbortController();
    const wait = vi.fn(async (_delayMs: number, signal: AbortSignal) => {
      controller.abort();
      expect(signal.aborted).toBe(true);
      throw new DOMException('The operation was aborted', 'AbortError');
    });

    const summary = await runWorkerLoop(
      async () => 0,
      {
        mode: 'continuous',
        batchSize: 5,
        pollIntervalMs: 500,
        signal: controller.signal,
      },
      { now: () => 20, wait },
    );

    expect(wait).toHaveBeenCalledWith(500, expect.any(AbortSignal));
    expect(summary).toMatchObject({
      stopReason: 'signal',
      iterations: 1,
      processed: 0,
      idleIterations: 1,
    });
  });

  it('does not start work when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const task = vi.fn(async () => 1);

    const summary = await runWorkerLoop(task, {
      mode: 'continuous',
      batchSize: 5,
      pollIntervalMs: 500,
      signal: controller.signal,
    });

    expect(task).not.toHaveBeenCalled();
    expect(summary).toMatchObject({
      stopReason: 'signal',
      iterations: 0,
      processed: 0,
      idleIterations: 0,
    });
  });

  it('fails closed on invalid counts and unsafe runtime options', async () => {
    await expect(
      runWorkerLoop(async () => 6, {
        mode: 'once',
        batchSize: 5,
        pollIntervalMs: 500,
      }),
    ).rejects.toThrow('invalid processed count');
    expect(() =>
      validateWorkerRuntimeOptions({
        mode: 'once',
        batchSize: WORKER_RUNTIME_MAX_BATCH_SIZE + 1,
        pollIntervalMs: 500,
      }),
    ).toThrow('batch size');
    expect(() =>
      validateWorkerRuntimeOptions({
        mode: 'continuous',
        batchSize: 1,
        pollIntervalMs: WORKER_RUNTIME_MIN_POLL_INTERVAL_MS - 1,
      }),
    ).toThrow('poll interval');
    expect(() =>
      validateWorkerRuntimeOptions({
        mode: 'once',
        batchSize: 1,
        pollIntervalMs: 500,
        maxIterations: 1,
      }),
    ).toThrow('One-shot');
  });
});
