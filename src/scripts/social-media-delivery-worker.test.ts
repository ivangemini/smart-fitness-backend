import { describe, expect, it, vi } from 'vitest';

import {
  parseSocialMediaDeliveryProcessArgs,
  runSocialMediaDeliveryProcess,
  SocialMediaDeliveryProcessError,
  type SocialMediaDeliveryOperation,
  type SocialMediaDeliveryProcessResources,
} from './social-media-delivery-worker.js';

const resources = (
  runOne: SocialMediaDeliveryProcessResources['runOne'],
  close = vi.fn(async () => undefined),
): SocialMediaDeliveryProcessResources => ({ runOne, close });

describe('social media delivery process CLI', () => {
  it('parses safe process defaults and bounded recovery options', () => {
    expect(parseSocialMediaDeliveryProcessArgs([])).toEqual({
      operation: 'process',
      mode: 'once',
      batchSize: 25,
      pollIntervalMs: 5_000,
    });
    expect(
      parseSocialMediaDeliveryProcessArgs([
        '--operation',
        'recover',
        '--mode',
        'continuous',
        '--batch-size',
        '8',
        '--poll-interval-ms',
        '750',
        '--max-iterations',
        '4',
      ]),
    ).toEqual({
      operation: 'recover',
      mode: 'continuous',
      batchSize: 8,
      pollIntervalMs: 750,
      maxIterations: 4,
    });
  });

  it('rejects unknown, duplicate, unbounded, and ambiguous options', () => {
    const invalidArgs = [
      ['--operation', 'publish'],
      ['--unknown', 'value'],
      ['--operation', 'process', '--operation', 'recover'],
      ['--batch-size', '101'],
      ['--mode', 'once', '--poll-interval-ms', '500'],
      ['--mode', 'once', '--max-iterations', '2'],
      ['--operation'],
    ];
    for (const args of invalidArgs) {
      expect(() => parseSocialMediaDeliveryProcessArgs(args)).toThrow(
        SocialMediaDeliveryProcessError,
      );
    }
  });

  it('processes ready delivery claims one at a time', async () => {
    const counts = [1, 1, 0];
    const operations: SocialMediaDeliveryOperation[] = [];
    const runOne = vi.fn(async (operation: SocialMediaDeliveryOperation) => {
      operations.push(operation);
      return counts.shift() ?? 0;
    });
    const close = vi.fn(async () => undefined);

    const summary = await runSocialMediaDeliveryProcess(
      ['--batch-size', '6'],
      {},
      {
        createResources: async () => resources(runOne, close),
        runtime: { now: () => 10 },
      },
    );

    expect(operations).toEqual(['process', 'process', 'process']);
    expect(close).toHaveBeenCalledTimes(1);
    expect(summary).toEqual({
      workerSchemaVersion: 1,
      worker: 'social_media_delivery',
      operation: 'process',
      schemaVersion: 1,
      mode: 'once',
      stopReason: 'once_completed',
      iterations: 1,
      processed: 2,
      idleIterations: 0,
      durationMs: 0,
    });
  });

  it('runs expired delivery-claim recovery through the same bounded runtime', async () => {
    const operations: SocialMediaDeliveryOperation[] = [];
    const counts = [1, 0];

    const summary = await runSocialMediaDeliveryProcess(
      ['--operation', 'recover', '--batch-size', '5'],
      {},
      {
        createResources: async () =>
          resources(async (operation) => {
            operations.push(operation);
            return counts.shift() ?? 0;
          }),
        runtime: { now: () => 15 },
      },
    );

    expect(operations).toEqual(['recover', 'recover']);
    expect(summary).toMatchObject({
      operation: 'recover',
      processed: 1,
      stopReason: 'once_completed',
    });
  });

  it('observes graceful shutdown between delivery claims', async () => {
    const controller = new AbortController();
    const runOne = vi.fn(async () => {
      controller.abort();
      return 1;
    });

    const summary = await runSocialMediaDeliveryProcess(
      ['--batch-size', '10'],
      {},
      {
        signal: controller.signal,
        createResources: async () => resources(runOne),
        runtime: { now: () => 20 },
      },
    );

    expect(runOne).toHaveBeenCalledTimes(1);
    expect(summary).toMatchObject({
      stopReason: 'signal',
      processed: 1,
      iterations: 1,
    });
  });

  it('supports continuous idle polling with privacy-safe aggregate output', async () => {
    const summary = await runSocialMediaDeliveryProcess(
      [
        '--mode',
        'continuous',
        '--batch-size',
        '4',
        '--poll-interval-ms',
        '500',
        '--max-iterations',
        '2',
      ],
      {},
      {
        createResources: async () => resources(async () => 0),
        runtime: {
          now: () => 25,
          wait: async () => undefined,
        },
      },
    );

    expect(summary).toMatchObject({
      stopReason: 'max_iterations',
      iterations: 2,
      processed: 0,
      idleIterations: 2,
    });
    expect(JSON.stringify(summary)).not.toMatch(
      /assetId|userId|objectKey|processingToken|providerPayload/u,
    );
  });

  it('closes resources when delivery processing fails', async () => {
    const close = vi.fn(async () => undefined);

    await expect(
      runSocialMediaDeliveryProcess(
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
      runSocialMediaDeliveryProcess(
        [],
        {},
        {
          createResources: async () => {
            throw new SocialMediaDeliveryProcessError('not_ready');
          },
        },
      ),
    ).rejects.toMatchObject({ kind: 'not_ready' });
  });
});
