import { describe, expect, it, vi } from 'vitest';

import type { MediaClassifierProviderResult } from '../../modules/media-moderation/contracts.js';
import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../../modules/media-moderation/provider.js';
import { runMediaClassifier, runMediaOcr } from './provider-runner.js';

const classifierInput = {
  schemaVersion: 1 as const,
  parserVersion: 1 as const,
  policyVersion: 'social-image-v1' as const,
  assetType: 'avatar' as const,
  image: Buffer.from('jpeg'),
  mimeType: 'image/jpeg' as const,
  width: 10,
  height: 10,
};

const ocrInput = {
  schemaVersion: 1 as const,
  parserVersion: 1 as const,
  image: Buffer.from('jpeg'),
  mimeType: 'image/jpeg' as const,
  width: 10,
  height: 10,
};

const validClassifierOutput = {
  schemaVersion: 1,
  parserVersion: 1,
  policyVersion: 'social-image-v1',
  categories: [],
  fitnessContexts: ['adult_gym_photo'],
  riskContexts: [],
};

describe('media moderation provider runners', () => {
  it('parses a strict classifier response and sanitizes identifiers', async () => {
    const provider: MediaClassifierProvider = {
      classifyImage: vi.fn().mockResolvedValue({
        status: 'completed',
        provider: `  ${'p'.repeat(100)}  `,
        model: ` ${'m'.repeat(200)} `,
        latencyMs: 12.8,
        output: validClassifierOutput,
      }),
    };
    const result = await runMediaClassifier(provider, classifierInput, {
      maxAttempts: 2,
      timeoutMs: 1000,
    });

    expect(result).toMatchObject({
      status: 'completed',
      attempts: 1,
      latencyMs: 12,
    });
    expect(result.providerIdentifier).toHaveLength(80);
    expect(result.modelIdentifier).toHaveLength(160);
  });

  it('fails closed after duplicate malformed classifier deliveries', async () => {
    const provider: MediaClassifierProvider = {
      classifyImage: vi.fn().mockResolvedValue({
        status: 'completed',
        provider: 'fake',
        model: 'fake-v1',
        latencyMs: 2,
        output: { ...validClassifierOutput, estimatedAge: 16 },
      }),
    };
    const result = await runMediaClassifier(provider, classifierInput, {
      maxAttempts: 2,
      timeoutMs: 1000,
    });

    expect(result).toMatchObject({
      status: 'failed',
      failureCode: 'classifier_invalid_result',
      reasonCode: 'classifier_invalid_result',
      attempts: 2,
    });
    expect(provider.classifyImage).toHaveBeenCalledTimes(2);
  });

  it('bounds thrown provider failures and returns a sanitized retry-exhausted result', async () => {
    const provider: MediaClassifierProvider = {
      classifyImage: vi
        .fn()
        .mockRejectedValue(new Error('sensitive provider payload')),
    };
    await expect(
      runMediaClassifier(provider, classifierInput, {
        maxAttempts: 2,
        timeoutMs: 1000,
      }),
    ).resolves.toMatchObject({
      status: 'failed',
      failureCode: 'classifier_retry_exhausted',
      reasonCode: 'classifier_failed',
      attempts: 2,
      providerIdentifier: null,
      modelIdentifier: null,
    });
    expect(provider.classifyImage).toHaveBeenCalledTimes(2);
  });

  it('bounds a hanging provider with a worker-owned timeout', async () => {
    vi.useFakeTimers();
    try {
      const provider: MediaClassifierProvider = {
        classifyImage: vi.fn(
          () => new Promise<MediaClassifierProviderResult>(() => undefined),
        ),
      };
      const resultPromise = runMediaClassifier(provider, classifierInput, {
        maxAttempts: 1,
        timeoutMs: 500,
      });
      await vi.advanceTimersByTimeAsync(500);
      await expect(resultPromise).resolves.toMatchObject({
        status: 'failed',
        failureCode: 'classifier_timeout',
        reasonCode: 'classifier_timeout',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('parses OCR text and rejects mismatched failure namespaces', async () => {
    const completed: MediaOcrProvider = {
      extractText: vi.fn().mockResolvedValue({
        status: 'completed',
        provider: 'ocr',
        model: 'ocr-v1',
        latencyMs: 5,
        output: { schemaVersion: 1, parserVersion: 1, text: 'Gym sign' },
      }),
    };
    await expect(
      runMediaOcr(completed, ocrInput, {
        maxAttempts: 1,
        timeoutMs: 1000,
      }),
    ).resolves.toMatchObject({
      status: 'completed',
      output: { text: 'Gym sign' },
    });

    const invalid: MediaOcrProvider = {
      extractText: vi.fn().mockResolvedValue({
        status: 'failed',
        failureCode: 'classifier_non_retryable_failure',
        retryable: false,
        latencyMs: 1,
      }),
    };
    await expect(
      runMediaOcr(invalid, ocrInput, {
        maxAttempts: 1,
        timeoutMs: 1000,
      }),
    ).resolves.toMatchObject({
      status: 'failed',
      failureCode: 'ocr_invalid_result',
    });
  });
});
