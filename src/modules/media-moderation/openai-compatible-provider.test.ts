import { describe, expect, it, vi } from 'vitest';

import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  type MediaClassifierInput,
  type MediaOcrInput,
} from './contracts.js';
import {
  OPENAI_COMPATIBLE_MEDIA_MAX_RESPONSE_BYTES,
  createOpenAiCompatibleMediaProviders,
} from './openai-compatible-provider.js';

const image = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

const classifierInput = (): MediaClassifierInput => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
  policyVersion: MEDIA_MODERATION_POLICY_VERSION,
  assetType: 'story_image',
  image,
  mimeType: 'image/jpeg',
  width: 32,
  height: 32,
  attempt: 1,
});

const ocrInput = (): MediaOcrInput => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_OCR_PARSER_VERSION,
  image,
  mimeType: 'image/jpeg',
  width: 32,
  height: 32,
  attempt: 1,
});

const okResponse = (content: unknown): Response =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(content) } }],
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

const createProviders = (fetchImpl: typeof fetch) =>
  createOpenAiCompatibleMediaProviders({
    baseUrl: 'https://model.example.test/v1',
    apiKey: 'test-secret',
    model: 'vision-test',
    classifierTimeoutMs: 8_000,
    ocrTimeoutMs: 8_000,
    fetchImpl,
  });

describe('openai-compatible media moderation provider', () => {
  it('classifies a normalized JPEG and validates the bounded schema', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      okResponse({
        schemaVersion: 1,
        parserVersion: 1,
        policyVersion: 'social-image-v1',
        categories: [],
        fitnessContexts: ['adult_gym_photo'],
        riskContexts: [],
      }),
    );
    const { classifierProvider } = createProviders(fetchImpl);

    const result = await classifierProvider.classifyImage(classifierInput());

    expect(result).toMatchObject({
      status: 'completed',
      provider: 'openai-compatible',
      model: 'vision-test',
      output: {
        schemaVersion: 1,
        parserVersion: 1,
        policyVersion: 'social-image-v1',
        categories: [],
        fitnessContexts: ['adult_gym_photo'],
        riskContexts: [],
      },
    });
    const request = fetchImpl.mock.calls[0]?.[1];
    expect(String(request?.body)).toContain('data:image/jpeg;base64,/9j/2Q==');
    expect(String(request?.body)).toContain('"detail":"low"');
    expect(String(request?.body)).not.toContain('test-secret');
  });

  it('extracts OCR text using the same bounded vision transport', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        okResponse({ schemaVersion: 1, parserVersion: 1, text: 'PR 100 kg' }),
      );
    const { ocrProvider } = createProviders(fetchImpl);

    const result = await ocrProvider.extractText(ocrInput());

    expect(result).toMatchObject({
      status: 'completed',
      provider: 'openai-compatible',
      model: 'vision-test',
      output: { schemaVersion: 1, parserVersion: 1, text: 'PR 100 kg' },
    });
    const request = fetchImpl.mock.calls[0]?.[1];
    expect(String(request?.body)).toContain('"detail":"high"');
  });

  it('fails closed when classifier JSON violates the media schema', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      okResponse({
        schemaVersion: 1,
        parserVersion: 1,
        policyVersion: 'social-image-v1',
        categories: [
          { category: 'not_allowed', confidence: 'high', severity: 'high' },
        ],
        fitnessContexts: [],
        riskContexts: [],
      }),
    );
    const { classifierProvider } = createProviders(fetchImpl);

    const result = await classifierProvider.classifyImage(classifierInput());

    expect(result).toMatchObject({
      status: 'retryable_failure',
      failureCode: 'classifier_invalid_result',
      retryable: true,
      provider: 'openai-compatible',
    });
  });

  it('rejects oversized successful provider bodies before parsing them', async () => {
    const oversizedBody = 'x'.repeat(
      OPENAI_COMPATIBLE_MEDIA_MAX_RESPONSE_BYTES + 1,
    );
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(oversizedBody, { status: 200 }));
    const { classifierProvider } = createProviders(fetchImpl);

    const result = await classifierProvider.classifyImage(classifierInput());

    expect(result).toMatchObject({
      status: 'retryable_failure',
      failureCode: 'classifier_invalid_result',
      retryable: true,
      provider: 'openai-compatible',
    });
    expect(JSON.stringify(result)).not.toContain(oversizedBody.slice(0, 64));
  });

  it('discards successful responses with oversized declared lengths', async () => {
    const cancelBody = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{}'));
      },
      cancel: cancelBody,
    });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(body, {
        status: 200,
        headers: {
          'content-length': String(
            OPENAI_COMPATIBLE_MEDIA_MAX_RESPONSE_BYTES + 1,
          ),
        },
      }),
    );
    const { classifierProvider } = createProviders(fetchImpl);

    const result = await classifierProvider.classifyImage(classifierInput());

    expect(result).toMatchObject({
      status: 'retryable_failure',
      failureCode: 'classifier_invalid_result',
      retryable: true,
      provider: 'openai-compatible',
    });
    expect(cancelBody).toHaveBeenCalledTimes(1);
  });

  it('maps retryable upstream HTTP failures and discards response payloads', async () => {
    const providerPayload = 'provider internal detail';
    const cancelBody = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(providerPayload));
      },
      cancel: cancelBody,
    });
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(body, { status: 429 }));
    const { ocrProvider } = createProviders(fetchImpl);

    const result = await ocrProvider.extractText(ocrInput());

    expect(result).toMatchObject({
      status: 'retryable_failure',
      failureCode: 'ocr_retry_exhausted',
      retryable: true,
      provider: 'openai-compatible',
    });
    expect(cancelBody).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain(providerPayload);
  });

  it('rejects attempts outside the bounded worker retry contract', async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const { classifierProvider } = createProviders(fetchImpl);

    const result = await classifierProvider.classifyImage({
      ...classifierInput(),
      attempt: 4,
    });

    expect(result).toMatchObject({
      status: 'failed',
      failureCode: 'classifier_non_retryable_failure',
      retryable: false,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
