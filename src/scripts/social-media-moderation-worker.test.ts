import { describe, expect, it, vi } from 'vitest';

import {
  parseSocialMediaModerationProcessArgs,
  runSocialMediaModerationProcess,
  shouldEnforceMediaOcrTextModeration,
  SocialMediaModerationProcessError,
  type SocialMediaModerationOperation,
  type SocialMediaModerationProcessResources,
} from './social-media-moderation-worker.js';

const resources = (
  runOne: SocialMediaModerationProcessResources['runOne'],
  close = vi.fn(async () => undefined),
): SocialMediaModerationProcessResources => ({ runOne, close });

describe('social media moderation process CLI', () => {
  it('parses safe process defaults and bounded recovery options', () => {
    expect(parseSocialMediaModerationProcessArgs([])).toEqual({
      operation: 'process',
      mode: 'once',
      batchSize: 25,
      pollIntervalMs: 5_000,
    });
    expect(
      parseSocialMediaModerationProcessArgs([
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

  it('enforces OCR moderation for OpenAI-compatible managed media', () => {
    expect(
      shouldEnforceMediaOcrTextModeration({
        SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED: false,
        MEDIA_CLASSIFIER_PROVIDER: 'openai_compatible',
        MEDIA_OCR_PROVIDER: 'openai_compatible',
      }),
    ).toBe(true);
    expect(
      shouldEnforceMediaOcrTextModeration({
        SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED: false,
        MEDIA_CLASSIFIER_PROVIDER: 'openai_compatible',
        MEDIA_OCR_PROVIDER: 'amazon_rekognition',
      }),
    ).toBe(true);
    expect(
      shouldEnforceMediaOcrTextModeration({
        SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED: false,
        MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
        MEDIA_OCR_PROVIDER: 'amazon_rekognition',
      }),
    ).toBe(false);
    expect(
      shouldEnforceMediaOcrTextModeration({
        SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED: true,
        MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
        MEDIA_OCR_PROVIDER: 'amazon_rekognition',
      }),
    ).toBe(true);
  });

  it('rejects unknown, duplicate, unbounded, and ambiguous options', () => {
    const invalidArgs = [
      ['--operation', 'classify'],
      ['--unknown', 'value'],
      ['--operation', 'process', '--operation', 'recover'],
      ['--batch-size', '101'],
      ['--mode', 'once', '--poll-interval-ms', '500'],
      ['--mode', 'once', '--max-iterations', '2'],
      ['--operation'],
    ];
    for (const args of invalidArgs) {
      expect(() => parseSocialMediaModerationProcessArgs(args)).toThrow(
        SocialMediaModerationProcessError,
      );
    }
  });

  it('processes moderation claims one at a time', async () => {
    const counts = [1, 1, 0];
    const operations: SocialMediaModerationOperation[] = [];
    const runOne = vi.fn(async (operation: SocialMediaModerationOperation) => {
      operations.push(operation);
      return counts.shift() ?? 0;
    });
    const close = vi.fn(async () => undefined);

    const summary = await runSocialMediaModerationProcess(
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
      worker: 'social_media_moderation',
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

  it('runs expired moderation-claim recovery through the same runtime', async () => {
    const operations: SocialMediaModerationOperation[] = [];
    const counts = [1, 0];

    const summary = await runSocialMediaModerationProcess(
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

  it('observes graceful shutdown between moderation claims', async () => {
    const controller = new AbortController();
    const runOne = vi.fn(async () => {
      controller.abort();
      return 1;
    });

    const summary = await runSocialMediaModerationProcess(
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

  it('supports continuous idle polling with privacy-safe output', async () => {
    const summary = await runSocialMediaModerationProcess(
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
      /assetId|userId|objectKey|processingToken|ocrText|providerPayload/u,
    );
  });

  it('closes resources when moderation processing fails', async () => {
    const close = vi.fn(async () => undefined);

    await expect(
      runSocialMediaModerationProcess(
        [],
        {},
        {
          createResources: async () =>
            resources(async () => {
              throw new Error('OCR plaintext must not be emitted');
            }, close),
        },
      ),
    ).rejects.toThrow('OCR plaintext');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('preserves a privacy-safe not-ready failure kind', async () => {
    await expect(
      runSocialMediaModerationProcess(
        [],
        {},
        {
          createResources: async () => {
            throw new SocialMediaModerationProcessError('not_ready');
          },
        },
      ),
    ).rejects.toMatchObject({ kind: 'not_ready' });
  });
});
