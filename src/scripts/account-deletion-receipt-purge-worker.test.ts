import { describe, expect, it, vi } from 'vitest';

import {
  AccountDeletionReceiptPurgeError,
  parseAccountDeletionReceiptPurgeArgs,
  runAccountDeletionReceiptPurge,
  type AccountDeletionReceiptPurgeResources,
} from './account-deletion-receipt-purge-worker.js';

const resources = (
  runOne: AccountDeletionReceiptPurgeResources['runOne'],
  close = vi.fn(async () => undefined),
): AccountDeletionReceiptPurgeResources => ({ runOne, close });

describe('account deletion receipt purge worker CLI', () => {
  it('parses safe one-shot defaults and bounded continuous options', () => {
    expect(parseAccountDeletionReceiptPurgeArgs([])).toEqual({
      mode: 'once',
      batchSize: 25,
      pollIntervalMs: 60_000,
    });
    expect(
      parseAccountDeletionReceiptPurgeArgs([
        '--mode',
        'continuous',
        '--batch-size',
        '40',
        '--poll-interval-ms',
        '750',
        '--max-iterations',
        '3',
      ]),
    ).toEqual({
      mode: 'continuous',
      batchSize: 40,
      pollIntervalMs: 750,
      maxIterations: 3,
    });
  });

  it('rejects unknown, duplicate, unbounded, and ambiguous options', () => {
    const invalidArgs = [
      ['--unknown', 'value'],
      ['--mode', 'once', '--mode', 'continuous'],
      ['--batch-size', '101'],
      ['--batch-size', '0'],
      ['--mode', 'once', '--poll-interval-ms', '500'],
      ['--mode', 'once', '--max-iterations', '2'],
      ['--mode'],
    ];
    for (const args of invalidArgs) {
      expect(() => parseAccountDeletionReceiptPurgeArgs(args)).toThrow(
        AccountDeletionReceiptPurgeError,
      );
    }
  });

  it('purges one receipt at a time up to the bounded runtime batch size', async () => {
    const counts = [1, 1, 0];
    const runOne = vi.fn(async () => counts.shift() ?? 0);
    const close = vi.fn(async () => undefined);

    const summary = await runAccountDeletionReceiptPurge(
      ['--batch-size', '5'],
      {},
      {
        createResources: async () => resources(runOne, close),
        runtime: { now: () => 100 },
      },
    );

    expect(runOne).toHaveBeenCalledTimes(3);
    expect(close).toHaveBeenCalledTimes(1);
    expect(summary).toEqual({
      workerSchemaVersion: 1,
      worker: 'account_deletion_receipt_purge',
      schemaVersion: 1,
      mode: 'once',
      stopReason: 'once_completed',
      iterations: 1,
      processed: 2,
      idleIterations: 0,
      durationMs: 0,
    });
  });

  it('supports bounded continuous retry after an idle iteration', async () => {
    const counts = [0, 1];
    const runOne = vi.fn(async () => counts.shift() ?? 0);
    const wait = vi.fn(async () => undefined);

    const summary = await runAccountDeletionReceiptPurge(
      [
        '--mode',
        'continuous',
        '--batch-size',
        '1',
        '--poll-interval-ms',
        '500',
        '--max-iterations',
        '2',
      ],
      {},
      {
        createResources: async () => resources(runOne),
        runtime: { now: () => 1, wait },
      },
    );

    expect(runOne).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({
      worker: 'account_deletion_receipt_purge',
      stopReason: 'max_iterations',
      iterations: 2,
      processed: 1,
      idleIterations: 1,
    });
  });

  it('observes abort before starting the next purge operation', async () => {
    const controller = new AbortController();
    const runOne = vi.fn(async () => {
      controller.abort();
      return 1;
    });

    const summary = await runAccountDeletionReceiptPurge(
      ['--batch-size', '5'],
      {},
      {
        signal: controller.signal,
        createResources: async () => resources(runOne),
        runtime: { now: () => 10 },
      },
    );

    expect(runOne).toHaveBeenCalledTimes(1);
    expect(summary.processed).toBe(1);
    expect(summary.iterations).toBe(1);
  });

  it('closes resources when purge processing fails', async () => {
    const close = vi.fn(async () => undefined);

    await expect(
      runAccountDeletionReceiptPurge(
        [],
        {},
        {
          createResources: async () =>
            resources(async () => {
              throw new Error('database unavailable');
            }, close),
        },
      ),
    ).rejects.toThrow('database unavailable');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps aggregate output free of receipt and account identifiers', async () => {
    const summary = await runAccountDeletionReceiptPurge(
      [],
      {},
      {
        createResources: async () => resources(async () => 0),
        runtime: { now: () => 0 },
      },
    );
    const serialized = JSON.stringify(summary);

    expect(serialized).not.toMatch(
      /requestId|userId|statusSecret|secretHash|email|token/u,
    );
  });
});
