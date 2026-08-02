import { describe, expect, it, vi } from 'vitest';

import {
  parseSocialMediaUploadExpiryArgs,
  runSocialMediaUploadExpiry,
  SocialMediaUploadExpiryError,
  type SocialMediaUploadExpiryResources,
} from './social-media-upload-expiry-worker.js';

const resources = (
  runOne: SocialMediaUploadExpiryResources['runOne'],
  close = vi.fn(async () => undefined),
): SocialMediaUploadExpiryResources => ({ runOne, close });

describe('social media upload expiry worker CLI', () => {
  it('parses safe one-shot defaults and bounded continuous options', () => {
    expect(parseSocialMediaUploadExpiryArgs([])).toEqual({
      mode: 'once',
      batchSize: 25,
      pollIntervalMs: 5_000,
    });
    expect(
      parseSocialMediaUploadExpiryArgs([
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
      expect(() => parseSocialMediaUploadExpiryArgs(args)).toThrow(
        SocialMediaUploadExpiryError,
      );
    }
  });

  it('expires one upload at a time up to the bounded runtime batch size', async () => {
    const counts = [1, 1, 0];
    const runOne = vi.fn(async () => counts.shift() ?? 0);
    const close = vi.fn(async () => undefined);

    const summary = await runSocialMediaUploadExpiry(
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
      worker: 'social_media_upload_expiry',
      schemaVersion: 1,
      mode: 'once',
      stopReason: 'once_completed',
      iterations: 1,
      processed: 2,
      idleIterations: 0,
      durationMs: 0,
    });
  });

  it('supports bounded continuous polling after an idle iteration', async () => {
    const counts = [1, 0];
    const runOne = vi.fn(async () => counts.shift() ?? 0);
    const wait = vi.fn(async () => undefined);

    const summary = await runSocialMediaUploadExpiry(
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
      worker: 'social_media_upload_expiry',
      stopReason: 'max_iterations',
      iterations: 2,
      processed: 1,
      idleIterations: 1,
    });
  });

  it('observes abort before starting the next expired-upload operation', async () => {
    const controller = new AbortController();
    const runOne = vi.fn(async () => {
      controller.abort();
      return 1;
    });

    const summary = await runSocialMediaUploadExpiry(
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

  it('closes resources when expiry processing fails', async () => {
    const close = vi.fn(async () => undefined);

    await expect(
      runSocialMediaUploadExpiry(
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
      runSocialMediaUploadExpiry(
        [],
        {},
        {
          createResources: async () => {
            throw new SocialMediaUploadExpiryError('not_ready');
          },
        },
      ),
    ).rejects.toMatchObject({ kind: 'not_ready' });
  });

  it('keeps aggregate output free of media and provider identifiers', async () => {
    const summary = await runSocialMediaUploadExpiry(
      [],
      {},
      {
        createResources: async () => resources(async () => 0),
        runtime: { now: () => 0 },
      },
    );
    const serialized = JSON.stringify(summary);

    expect(serialized).not.toMatch(
      /assetId|userId|objectKey|signedUrl|provider|credential|token|email/u,
    );
  });
});
