import { describe, expect, it, vi } from 'vitest';

import {
  runWorkerClaimBatch,
  WORKER_RUNTIME_MAX_CLAIMS_PER_BATCH,
} from './run-batch.js';

describe('abort-aware worker claim batch', () => {
  it('processes one claim at a time up to the bounded limit', async () => {
    const task = vi.fn(async () => 1);
    const controller = new AbortController();

    await expect(
      runWorkerClaimBatch(task, {
        limit: 4,
        signal: controller.signal,
      }),
    ).resolves.toBe(4);
    expect(task).toHaveBeenCalledTimes(4);
  });

  it('stops when no eligible claim remains', async () => {
    const counts = [1, 1, 0, 1];
    const task = vi.fn(async () => counts.shift() ?? 0);

    await expect(
      runWorkerClaimBatch(task, {
        limit: 10,
        signal: new AbortController().signal,
      }),
    ).resolves.toBe(2);
    expect(task).toHaveBeenCalledTimes(3);
  });

  it('observes graceful shutdown between claimed operations', async () => {
    const controller = new AbortController();
    const task = vi.fn(async () => {
      controller.abort();
      return 1;
    });

    await expect(
      runWorkerClaimBatch(task, {
        limit: 10,
        signal: controller.signal,
      }),
    ).resolves.toBe(1);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('does not start work when already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const task = vi.fn(async () => 1);

    await expect(
      runWorkerClaimBatch(task, {
        limit: 10,
        signal: controller.signal,
      }),
    ).resolves.toBe(0);
    expect(task).not.toHaveBeenCalled();
  });

  it('fails closed on invalid limits and non-single-claim counts', async () => {
    await expect(
      runWorkerClaimBatch(async () => 2, {
        limit: 1,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('single-claim');
    await expect(
      runWorkerClaimBatch(async () => 0, {
        limit: WORKER_RUNTIME_MAX_CLAIMS_PER_BATCH + 1,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('claim batch limit');
  });
});
