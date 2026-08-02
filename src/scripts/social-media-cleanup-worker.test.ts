import { describe, expect, it, vi } from 'vitest';

import {
  parseSocialMediaCleanupWorkerArgs,
  runSocialMediaCleanupWorker,
  SocialMediaCleanupWorkerError,
  type SocialMediaCleanupWorkerResources,
} from './social-media-cleanup-worker.js';

const resources = (
  runOne: SocialMediaCleanupWorkerResources['runOne'],
  close = vi.fn(async () => undefined),
): SocialMediaCleanupWorkerResources => ({ runOne, close });

describe('social media cleanup worker CLI', () => {
  it('parses safe one-shot defaults and bounded continuous options', () => {
    expect(parseSocialMediaCleanupWorkerArgs([])).toEqual({
      mode: 'once',
      batchSize: 25,
      pollIntervalMs: 5_000,
    });
    expect(
      parseSocialMediaCleanupWorkerArgs([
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
      ['--mode', 'once', '--poll-interval-ms', '500'],
      ['--mode', 'once', '--max-iterations', '2'],
      ['--mode'],
    ];
    for (const args of invalidArgs) {
      expect(() => parseSocialMediaCleanupWorkerArgs(args)).toThrow(
        SocialMediaCleanupWorkerError,
      );
    }
  });

  it('runs one bounded cleanup batch claim by claim and closes resources', async () => {
    const counts = [1, 1, 1, 1, 1, 0];
    const runOne = vi.fn(async () => counts.shift() ?? 0);
    const close = vi.fn(async () => undefined);

    const summary = await runSocialMediaCleanupWorker(
      ['--batch-size', '12'],
      {},
      {
        createResources: async () => resources(runOne, close),
        runtime: { now: () => 100 },
      },
    );

    expect(runOne).toHaveBeenCalledTimes(6);
    expect(close).toHaveBeenCalledTimes(1);
    expect(summary).toEqual({
      workerSchemaVersion: 1,
      worker: 'social_media_cleanup',
      schemaVersion: 1,
      mode: 'once',
      stopReason: 'once_completed',
      iterations: 1,
      processed: 5,
      idleIterations: 0,
      durationMs: 0,
    });
  });

  it('observes graceful shutdown between individual cleanup claims', async () => {
    const controller = new AbortController();
    const runOne = vi.fn(async () => {
      controller.abort();
      return 1;
    });

    const summary = await runSocialMediaCleanupWorker(
      ['--batch-size', '10'],
      {},
      {
        signal: controller.signal,
        createResources: async () => resources(runOne),
        runtime: { now: () => 1 },
      },
    );

    expect(runOne).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({
      stopReason: 'signal',
      iterations: 1,
      processed: 1,
    });
  });

  it('supports bounded continuous execution without exposing work details', async () => {
    const counts = [1, 1, 0, 0];
    const runOne = vi.fn(async () => counts.shift() ?? 0);

    const summary = await runSocialMediaCleanupWorker(
      [
        '--mode',
        'continuous',
        '--batch-size',
        '10',
        '--poll-interval-ms',
        '500',
        '--max-iterations',
        '2',
      ],
      {},
      {
        createResources: async () => resources(runOne),
        runtime: {
          now: () => 1,
          wait: async () => undefined,
        },
      },
    );

    expect(summary).toMatchObject({
      worker: 'social_media_cleanup',
      stopReason: 'max_iterations',
      iterations: 2,
      processed: 2,
      idleIterations: 1,
    });
    expect(Object.keys(summary)).not.toContain('assetId');
    expect(Object.keys(summary)).not.toContain('objectKey');
  });

  it('closes resources when the cleanup task fails', async () => {
    const close = vi.fn(async () => undefined);

    await expect(
      runSocialMediaCleanupWorker(
        [],
        {},
        {
          createResources: async () =>
            resources(async () => {
              throw new Error('private object key must not be emitted');
            }, close),
        },
      ),
    ).rejects.toThrow('private object key');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('preserves a privacy-safe not-ready failure kind', async () => {
    await expect(
      runSocialMediaCleanupWorker(
        [],
        {},
        {
          createResources: async () => {
            throw new SocialMediaCleanupWorkerError('not_ready');
          },
        },
      ),
    ).rejects.toMatchObject({ kind: 'not_ready' });
  });
});
