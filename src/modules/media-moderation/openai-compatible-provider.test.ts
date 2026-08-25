import { describe, expect, it, vi } from 'vitest';

import {
  OpenAiCompatibleMediaClassifierProvider,
  OpenAiCompatibleMediaOcrProvider,
} from './openai-compatible-provider.js';

const classifierInput = {
  schemaVersion: 1 as const,
  parserVersion: 1 as const,
  policyVersion: 'social-image-v1' as const,
  assetType: 'story_image' as const,
  image: Buffer.from([1, 2, 3]),
  mimeType: 'image/jpeg' as const,
  width: 1080,
  height: 1920,
  attempt: 1,
};

const ocrInput = {
  schemaVersion: 1 as const,
  parserVersion: 1 as const,
  image: Buffer.from([4, 5, 6]),
  mimeType: 'image/jpeg' as const,
  width: 1080,
  height: 1920,
  attempt: 1,
};

const chatResponse = (content: unknown, status = 200): Response =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(content) } }],
    }),
    { status, headers: { 'content-type': 'application/json' } },
  );

describe('OpenAI-compatible media providers', () => {
  it('sends the normalized Story image to the classifier and validates its schema', async () => {
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        void url;
        void init;
        return chatResponse({
          schemaVersion: 1,
          parserVersion: 1,
          policyVersion: 'social-image-v1',
          categories: [],
          fitnessContexts: ['progress_photo'],
          riskContexts: [],
        });
      },
    );
    const provider = new OpenAiCompatibleMediaClassifierProvider({
      baseUrl: 'https://moderation.example.test/v1/',
      apiKey: 'shared-secret-key',
      model: 'vision-model',
      timeoutMs: 8_000,
      fetchImpl: fetchImpl as typeof fetch,
    });

    const result = await provider.classifyImage(classifierInput);

    expect(result).toMatchObject({
      status: 'completed',
      provider: 'openai-compatible',
      model: 'vision-model',
      output: {
        schemaVersion: 1,
        parserVersion: 1,
        policyVersion: 'social-image-v1',
        fitnessContexts: ['progress_photo'],
      },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      'https://moderation.example.test/v1/chat/completions',
    );
    const init = fetchImpl.mock.calls[0]?.[1];
    const body = String(init?.body ?? '');
    expect(body).toContain('data:image/jpeg;base64,AQID');
    expect(body).toContain('story_image');
    expect(body).not.toContain('shared-secret-key');
    expect(init?.headers).toMatchObject({
      authorization: 'Bearer shared-secret-key',
      'content-type': 'application/json',
    });
  });

  it('extracts bounded OCR text through the same multimodal endpoint', async () => {
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        void url;
        void init;
        return chatResponse({
          schemaVersion: 1,
          parserVersion: 1,
          text: 'GYM 24/7',
        });
      },
    );
    const provider = new OpenAiCompatibleMediaOcrProvider({
      baseUrl: 'https://moderation.example.test/v1',
      apiKey: 'shared-secret-key',
      model: 'vision-model',
      timeoutMs: 8_000,
      fetchImpl: fetchImpl as typeof fetch,
    });

    const result = await provider.extractText(ocrInput);

    expect(result).toMatchObject({
      status: 'completed',
      provider: 'openai-compatible',
      model: 'vision-model',
      output: { schemaVersion: 1, parserVersion: 1, text: 'GYM 24/7' },
    });
    const body = String(fetchImpl.mock.calls[0]?.[1]?.body ?? '');
    expect(body).toContain('data:image/jpeg;base64,BAUG');
  });

  it('fails closed when classifier JSON violates the media contract', async () => {
    const provider = new OpenAiCompatibleMediaClassifierProvider({
      baseUrl: 'https://moderation.example.test/v1',
      apiKey: 'shared-secret-key',
      model: 'vision-model',
      timeoutMs: 8_000,
      fetchImpl: (async () =>
        chatResponse({
          schemaVersion: 1,
          parserVersion: 1,
          policyVersion: 'social-image-v1',
          categories: [{ category: 'made_up_category' }],
          fitnessContexts: [],
          riskContexts: [],
        })) as typeof fetch,
    });

    await expect(provider.classifyImage(classifierInput)).resolves.toMatchObject({
      status: 'failed',
      failureCode: 'classifier_invalid_result',
      retryable: false,
    });
  });

  it('fails closed when OCR output violates its bounded schema', async () => {
    const provider = new OpenAiCompatibleMediaOcrProvider({
      baseUrl: 'https://moderation.example.test/v1',
      apiKey: 'shared-secret-key',
      model: 'vision-model',
      timeoutMs: 8_000,
      fetchImpl: (async () =>
        chatResponse({
          schemaVersion: 1,
          parserVersion: 1,
          text: 'x'.repeat(5001),
        })) as typeof fetch,
    });

    await expect(provider.extractText(ocrInput)).resolves.toMatchObject({
      status: 'failed',
      failureCode: 'ocr_invalid_result',
      retryable: false,
    });
  });

  it('maps retryable HTTP failures to retryable media failures', async () => {
    const provider = new OpenAiCompatibleMediaClassifierProvider({
      baseUrl: 'https://moderation.example.test/v1',
      apiKey: 'shared-secret-key',
      model: 'vision-model',
      timeoutMs: 8_000,
      fetchImpl: (async () =>
        new Response('{"error":"busy"}', { status: 503 })) as typeof fetch,
    });

    await expect(provider.classifyImage(classifierInput)).resolves.toMatchObject({
      status: 'retryable_failure',
      failureCode: 'classifier_retry_exhausted',
      retryable: true,
    });
  });
});
