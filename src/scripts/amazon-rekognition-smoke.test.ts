import { describe, expect, it, vi } from 'vitest';

import type {
  MediaClassifierProvider,
  MediaOcrProvider,
} from '../modules/media-moderation/index.js';
import { runAmazonRekognitionSmoke } from './amazon-rekognition-smoke.js';

const completedClassifier = (): MediaClassifierProvider => ({
  async classifyImage() {
    return {
      status: 'completed',
      provider: 'test',
      model: '7.0',
      latencyMs: 1,
      output: {},
    };
  },
});

const completedOcr = (): MediaOcrProvider => ({
  async extractText() {
    return {
      status: 'completed',
      provider: 'test',
      model: '3.0',
      latencyMs: 1,
      output: {},
    };
  },
});

describe('Amazon Rekognition smoke', () => {
  it('reports bounded success without provider payloads', async () => {
    const evidence = await runAmazonRekognitionSmoke({
      classifierProvider: completedClassifier(),
      ocrProvider: completedOcr(),
      createFixture: async () => Buffer.from('synthetic-fixture'),
    });

    expect(evidence).toEqual({
      schemaVersion: 1,
      feature: 'amazon_rekognition',
      configured: true,
      classifier: true,
      ocr: true,
      ready: true,
    });
    expect(JSON.stringify(evidence)).not.toMatch(
      /access|secret|token|endpoint|region|image|payload|model|providerName/u,
    );
  });

  it('fails closed when classifier execution fails', async () => {
    const extractText = vi.fn(async () => ({
      status: 'completed' as const,
      provider: 'test',
      model: '3.0',
      latencyMs: 1,
      output: {},
    }));
    const classifierProvider: MediaClassifierProvider = {
      async classifyImage() {
        return {
          status: 'failed',
          failureCode: 'classifier_non_retryable_failure',
          retryable: false,
          latencyMs: 1,
        };
      },
    };

    const evidence = await runAmazonRekognitionSmoke({
      classifierProvider,
      ocrProvider: { extractText },
      createFixture: async () => Buffer.from('synthetic-fixture'),
    });

    expect(evidence).toMatchObject({
      configured: true,
      classifier: false,
      ocr: false,
      ready: false,
      failureStage: 'classifier',
    });
    expect(extractText).not.toHaveBeenCalled();
  });

  it('fails closed when OCR execution fails', async () => {
    const ocrProvider: MediaOcrProvider = {
      async extractText() {
        return {
          status: 'failed',
          failureCode: 'ocr_non_retryable_failure',
          retryable: false,
          latencyMs: 1,
        };
      },
    };

    const evidence = await runAmazonRekognitionSmoke({
      classifierProvider: completedClassifier(),
      ocrProvider,
      createFixture: async () => Buffer.from('synthetic-fixture'),
    });

    expect(evidence).toMatchObject({
      configured: true,
      classifier: true,
      ocr: false,
      ready: false,
      failureStage: 'ocr',
    });
  });

  it('fails closed without configured Rekognition providers', async () => {
    const evidence = await runAmazonRekognitionSmoke({
      config: {
        NODE_ENV: 'production',
        MEDIA_CLASSIFIER_PROVIDER: 'unavailable',
        MEDIA_OCR_PROVIDER: 'unavailable',
      },
    });

    expect(evidence).toMatchObject({
      configured: false,
      classifier: false,
      ocr: false,
      ready: false,
      failureStage: 'configuration',
    });
  });
});
