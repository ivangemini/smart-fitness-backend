import { describe, expect, it, vi } from 'vitest';

import {
  parsePushDeliveryProcessArgs,
  PushDeliveryProcessError,
  runPushDeliveryProcess,
} from './push-delivery-worker.js';

describe('push delivery worker process', () => {
  it('defaults to a bounded one-shot batch', () => {
    const result = parsePushDeliveryProcessArgs([]);
    expect(result).toEqual({ batchSize: 25 });
  });

  it('accepts an explicit bounded batch size', () => {
    const args = ['--batch-size', '10'];
    const result = parsePushDeliveryProcessArgs(args);
    expect(result).toEqual({ batchSize: 10 });
  });

  it('rejects unknown or out-of-range arguments', () => {
    const unknownArgs = ['--mode', 'continuous'];
    const oversizedArgs = ['--batch-size', '101'];
    const parseUnknown = () => parsePushDeliveryProcessArgs(unknownArgs);
    const parseOversized = () => parsePushDeliveryProcessArgs(oversizedArgs);

    expect(parseUnknown).toThrow(PushDeliveryProcessError);
    expect(parseOversized).toThrow(PushDeliveryProcessError);
  });

  it('returns aggregate worker counters and always closes resources', async () => {
    const runOnce = vi.fn(async () => ({
      candidates: 3,
      claimed: 2,
      finalized: 2,
      stale: 1,
    }));
    const close = vi.fn(async () => undefined);
    const createResources = vi.fn(async () => ({ runOnce, close }));
    const dependencies = { createResources };
    const args = ['--batch-size', '7'];
    const summary = await runPushDeliveryProcess(args, {}, dependencies);

    expect(summary).toEqual({
      workerSchemaVersion: 1,
      worker: 'push_delivery',
      candidates: 3,
      claimed: 2,
      finalized: 2,
      stale: 1,
    });
    expect(runOnce).toHaveBeenCalledWith(7);
    expect(close).toHaveBeenCalledOnce();
  });

  it('closes resources when the worker fails', async () => {
    const runOnce = vi.fn(async () => {
      throw new Error('worker error');
    });
    const close = vi.fn(async () => undefined);
    const createResources = vi.fn(async () => ({ runOnce, close }));
    const dependencies = { createResources };
    const processPromise = runPushDeliveryProcess([], {}, dependencies);

    await expect(processPromise).rejects.toThrow('worker error');
    expect(close).toHaveBeenCalledOnce();
  });
});
