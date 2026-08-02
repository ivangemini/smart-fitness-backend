import { describe, expect, it } from 'vitest';

import type { AppConfig } from '../config/env.js';
import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
} from '../modules/media-moderation/index.js';
import type {
  ProviderHttpRequest,
  ProviderHttpResponse,
  ProviderHttpTransport,
} from '../modules/provider-http/index.js';
import { createConfiguredRekognitionProviders } from './rekognition-provider-runtime.js';

const config = (): Partial<AppConfig> => ({
  MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
  MEDIA_OCR_PROVIDER: 'amazon_rekognition',
  AMAZON_REKOGNITION_REGION: 'eu-west-1',
  AMAZON_REKOGNITION_ACCESS_KEY_ID: 'AKIDEXAMPLE',
  AMAZON_REKOGNITION_SECRET_ACCESS_KEY: 'configured-secret',
  MEDIA_CLASSIFIER_TIMEOUT_MS: 2_000,
  MEDIA_OCR_TIMEOUT_MS: 3_000,
});

const response = (body: unknown): ProviderHttpResponse => ({
  status: 200,
  classification: 'success',
  contentType: 'application/x-amz-json-1.1',
  body: Buffer.from(JSON.stringify(body), 'utf8'),
  rateLimit: { retryAfterMs: null, remaining: null, resetAt: null },
});

describe('Rekognition provider composition', () => {
  it('composes both selected adapters through one injected transport', async () => {
    const requests: ProviderHttpRequest[] = [];
    const transport: ProviderHttpTransport = {
      request: async (request) => {
        requests.push(request);
        const target = request.headers?.['x-amz-target'];
        if (target === 'RekognitionService.DetectModerationLabels') {
          return response({
            ModerationLabels: [],
            ModerationModelVersion: '7.0',
          });
        }
        if (target === 'RekognitionService.DetectText') {
          return response({
            TextDetections: [],
            TextModelVersion: '3.0',
          });
        }
        throw new Error('Unexpected target');
      },
    };
    const providers = createConfiguredRekognitionProviders(config(), {
      providerHttpTransport: transport,
    });

    expect(providers.classifierConfigured).toBe(true);
    expect(providers.ocrConfigured).toBe(true);
    await expect(
      providers.classifierProvider?.classifyImage({
        schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
        parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
        policyVersion: MEDIA_MODERATION_POLICY_VERSION,
        assetType: 'avatar',
        image: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
        mimeType: 'image/jpeg',
        width: 1,
        height: 1,
        attempt: 1,
      }),
    ).resolves.toMatchObject({
      status: 'completed',
      provider: 'amazon_rekognition',
      model: '7.0',
    });
    await expect(
      providers.ocrProvider?.extractText({
        schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
        parserVersion: MEDIA_OCR_PARSER_VERSION,
        image: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
        mimeType: 'image/jpeg',
        width: 1,
        height: 1,
        attempt: 1,
      }),
    ).resolves.toMatchObject({
      status: 'completed',
      provider: 'amazon_rekognition',
      model: '3.0',
    });

    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({
      url: 'https://rekognition.eu-west-1.amazonaws.com/',
      timeoutMs: 2_000,
    });
    expect(requests[1]).toMatchObject({
      url: 'https://rekognition.eu-west-1.amazonaws.com/',
      timeoutMs: 3_000,
    });
  });

  it('keeps absent and incomplete settings unavailable without transport use', () => {
    let calls = 0;
    const transport: ProviderHttpTransport = {
      request: async () => {
        calls += 1;
        throw new Error('Transport must remain unused');
      },
    };

    expect(
      createConfiguredRekognitionProviders(
        {
          MEDIA_CLASSIFIER_PROVIDER: 'amazon_rekognition',
          MEDIA_OCR_PROVIDER: 'amazon_rekognition',
          AMAZON_REKOGNITION_REGION: 'eu-west-1',
          AMAZON_REKOGNITION_ACCESS_KEY_ID: 'AKIDEXAMPLE',
        },
        { providerHttpTransport: transport },
      ),
    ).toEqual({ classifierConfigured: false, ocrConfigured: false });
    expect(calls).toBe(0);
  });

  it('does not expose provider settings through its bounded state', () => {
    const providers = createConfiguredRekognitionProviders(config(), {
      providerHttpTransport: {
        request: async () => {
          throw new Error('unused');
        },
      },
    });
    const serialized = JSON.stringify({
      classifierConfigured: providers.classifierConfigured,
      ocrConfigured: providers.ocrConfigured,
    });

    expect(serialized).toBe(
      '{"classifierConfigured":true,"ocrConfigured":true}',
    );
    expect(serialized).not.toContain('configured-secret');
    expect(serialized).not.toContain('AKIDEXAMPLE');
    expect(serialized).not.toContain('eu-west-1');
  });
});
