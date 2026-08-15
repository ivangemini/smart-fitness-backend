import { describe, expect, it, vi } from 'vitest';

import {
  parsePushDeliveryProcessArgs,
  PushDeliveryProcessError,
  runPushDeliveryProcess,
} from './push-delivery-worker.js';

describe('push delivery worker process', () => {
  it('defaults to a bounded one-shot batch', () => {
    expect(parsePushDeliveryProcessArgs([])).toEqual({ batchSize: 25 });
  });

  it('accepts an explicit bounded batch size', () => {
    expect(parsePushDeliveryProcessArgs(['--batch-size', '10'])).toEqual({
      batchSize: 10,
    });
  });

  it('rejects unknown or out-of-range arguments', () => {
    expect(() => parsePushDeliveryProcessArgs(['--mode', 'continuous'])).toThrow(
      PushDeliveryProcessError,
    );
    expect(() => parsePushDeliveryProcessArgs(['--batch-size', '101'])).toThrow(
      PushDeliveryProcessError,
    );
  });

  it('returns aggregate worker counters and always closes resources', async () => {
    const runOnce = vi.fn(async () => ({
      candidates: 3,
      claimed: 2,
      finalized: 2,
      stale: 1,
    }));
    const close = vi.fn(async () => undefined);

    await expect(
      runPushDeliveryProcess(
        ['--batch-size', '7'],
        {},
        {
          createResources: vi.fn(async () => ({ runOnce, close })),
        },
      ),
    ).resolves.toEqual({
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
    const close = vi.fn(async () => undefined);

    await expect(
      runPushDeliveryProcess(
        [],
        {},
        {
          createResources: vi.fn(async () => ({
            runOnce: vi.fn(async () => {
              throw new Error('provider failure');
            }),
            close,
          })),
        },
      ),
    ).rejects.toThrow('provider failure');

    expect(close).toHaveBeenCalledOnce();
  });
});
