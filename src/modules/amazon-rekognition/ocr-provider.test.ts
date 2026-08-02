import { describe, expect, it } from 'vitest';

import {
  MEDIA_MODERATION_SCHEMA_VERSION,
  MEDIA_OCR_PARSER_VERSION,
  type MediaOcrInput,
} from '../media-moderation/contracts.js';
import {
  ProviderHttpCircuitBreaker,
  ProviderHttpTransportError,
  type ProviderHttpRequest,
  type ProviderHttpResponse,
  type ProviderHttpTransport,
} from '../provider-http/index.js';
import { runMediaOcr } from '../../services/social-media-moderation/provider-runner.js';
import { createAmazonRekognitionOcrProvider } from './ocr-provider.js';

const ocrInput = (overrides: Partial<MediaOcrInput> = {}): MediaOcrInput => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_OCR_PARSER_VERSION,
  image: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  mimeType: 'image/jpeg',
  width: 1,
  height: 1,
  attempt: 1,
  ...overrides,
});

const geometry = {
  BoundingBox: { Height: 0.1, Left: 0.2, Top: 0.3, Width: 0.4 },
  Polygon: [
    { X: 0.2, Y: 0.3 },
    { X: 0.6, Y: 0.3 },
    { X: 0.6, Y: 0.4 },
    { X: 0.2, Y: 0.4 },
  ],
};

const successBody = (text = 'TRAIN HARD'): Buffer =>
  Buffer.from(
    JSON.stringify({
      TextDetections: [
        {
          Confidence: 99,
          DetectedText: text,
          Geometry: geometry,
          Id: 0,
          Type: 'LINE',
        },
        {
          Confidence: 98,
          DetectedText: 'TRAIN',
          Geometry: geometry,
          Id: 1,
          ParentId: 0,
          Type: 'WORD',
        },
        {
          Confidence: 98,
          DetectedText: 'HARD',
          Geometry: geometry,
          Id: 2,
          ParentId: 0,
          Type: 'WORD',
        },
      ],
      TextModelVersion: '3.0',
    }),
    'utf8',
  );

const httpResponse = (
  overrides: Partial<ProviderHttpResponse> = {},
): ProviderHttpResponse => ({
  status: 200,
  classification: 'success',
  contentType: 'application/x-amz-json-1.1',
  body: successBody(),
  rateLimit: { retryAfterMs: null, remaining: null, resetAt: null },
  ...overrides,
});

const credentials = {
  accessKeyId: 'AKIDEXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
};

const createTransport = (
  implementation: (input: ProviderHttpRequest) => Promise<ProviderHttpResponse>,
): { transport: ProviderHttpTransport; requests: ProviderHttpRequest[] } => {
  const requests: ProviderHttpRequest[] = [];
  return {
    requests,
    transport: {
      request: async (input) => {
        requests.push(input);
        return implementation(input);
      },
    },
  };
};

describe('Amazon Rekognition OCR provider', () => {
  it('performs one signed bounded request and returns strict OCR output', async () => {
    const fake = createTransport(async () => httpResponse());
    const ticks = [1_000, 1_125];
    const provider = createAmazonRekognitionOcrProvider({
      region: 'eu-central-1',
      credentials,
      timeoutMs: 2_000,
      transport: fake.transport,
      now: () => new Date('2026-08-03T00:00:00.000Z'),
      nowMs: () => ticks.shift() ?? 1_125,
    });

    await expect(provider.extractText(ocrInput())).resolves.toEqual({
      status: 'completed',
      provider: 'amazon_rekognition',
      model: '3.0',
      latencyMs: 125,
      output: {
        schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
        parserVersion: MEDIA_OCR_PARSER_VERSION,
        text: 'TRAIN HARD',
      },
    });
    expect(fake.requests).toHaveLength(1);
    expect(fake.requests[0]).toMatchObject({
      method: 'POST',
      url: 'https://rekognition.eu-central-1.amazonaws.com/',
      timeoutMs: 2_000,
      maxResponseBytes: 256 * 1024,
      signal: expect.any(AbortSignal),
    });
    expect(fake.requests[0]?.headers).not.toHaveProperty('host');
    expect(fake.requests[0]?.headers?.['x-amz-target']).toBe(
      'RekognitionService.DetectText',
    );
    expect(fake.requests[0]?.headers?.authorization).toContain(
      '/eu-central-1/rekognition/aws4_request',
    );
    expect(fake.requests[0]?.headers?.authorization).not.toContain(
      credentials.secretAccessKey,
    );
  });

  it('promotes Rekognition throughput errors before circuit accounting', async () => {
    const fake = createTransport(async () =>
      httpResponse({
        status: 400,
        classification: 'terminal_failure',
        body: Buffer.from(
          JSON.stringify({
            __type: 'ProvisionedThroughputExceededException',
            Message: 'provider detail that must not escape',
          }),
        ),
      }),
    );
    const circuitBreaker = new ProviderHttpCircuitBreaker({
      failureThreshold: 1,
      openMs: 1_000,
      now: () => 10_000,
    });
    const provider = createAmazonRekognitionOcrProvider({
      region: 'eu-west-1',
      credentials,
      timeoutMs: 2_000,
      transport: fake.transport,
      circuitBreaker,
    });

    await expect(provider.extractText(ocrInput())).resolves.toMatchObject({
      status: 'retryable_failure',
      failureCode: 'ocr_retry_exhausted',
      retryable: true,
    });
    await expect(provider.extractText(ocrInput())).resolves.toMatchObject({
      status: 'retryable_failure',
      failureCode: 'ocr_retry_exhausted',
      retryable: true,
    });
    expect(fake.requests).toHaveLength(1);
  });

  it('maps retryable and terminal HTTP outcomes without internal retry', async () => {
    const responses = [
      httpResponse({
        status: 503,
        classification: 'retryable_failure',
        body: Buffer.alloc(0),
      }),
      httpResponse({
        status: 403,
        classification: 'terminal_failure',
        body: Buffer.from('{"Message":"denied"}'),
      }),
    ];
    const fake = createTransport(
      async () => responses.shift() ?? httpResponse(),
    );
    const provider = createAmazonRekognitionOcrProvider({
      region: 'eu-west-2',
      credentials,
      timeoutMs: 2_000,
      transport: fake.transport,
    });

    await expect(provider.extractText(ocrInput())).resolves.toMatchObject({
      status: 'retryable_failure',
      failureCode: 'ocr_retry_exhausted',
      retryable: true,
    });
    await expect(provider.extractText(ocrInput())).resolves.toMatchObject({
      status: 'failed',
      failureCode: 'ocr_non_retryable_failure',
      retryable: false,
    });
    expect(fake.requests).toHaveLength(2);
  });

  it('maps bounded transport errors into OCR failure codes', async () => {
    const cases = [
      ['timeout', 'timeout', 'ocr_timeout', true],
      ['network_error', 'retryable_failure', 'ocr_retry_exhausted', true],
      ['circuit_open', 'retryable_failure', 'ocr_retry_exhausted', true],
      ['response_too_large', 'failed', 'ocr_invalid_result', false],
      ['invalid_response', 'failed', 'ocr_invalid_result', false],
      ['invalid_request', 'unavailable', 'ocr_unavailable', true],
    ] as const;

    for (const [code, status, failureCode, retryable] of cases) {
      const fake = createTransport(async () => {
        throw new ProviderHttpTransportError(code);
      });
      const provider = createAmazonRekognitionOcrProvider({
        region: 'us-west-2',
        credentials,
        timeoutMs: 2_000,
        transport: fake.transport,
      });
      await expect(provider.extractText(ocrInput())).resolves.toMatchObject({
        status,
        failureCode,
        retryable,
      });
      expect(fake.requests).toHaveLength(1);
    }
  });

  it('fails closed for invalid media type, malformed JSON, and model drift', async () => {
    const responses = [
      httpResponse({ contentType: 'text/plain' }),
      httpResponse({ body: Buffer.from('{not-json') }),
      httpResponse({
        body: Buffer.from(
          JSON.stringify({ TextDetections: [], TextModelVersion: '4.0' }),
        ),
      }),
    ];
    const fake = createTransport(
      async () => responses.shift() ?? httpResponse(),
    );
    const provider = createAmazonRekognitionOcrProvider({
      region: 'ap-southeast-1',
      credentials,
      timeoutMs: 2_000,
      transport: fake.transport,
    });

    for (let index = 0; index < 3; index += 1) {
      await expect(provider.extractText(ocrInput())).resolves.toMatchObject({
        status: 'failed',
        failureCode: 'ocr_invalid_result',
        retryable: false,
      });
    }
  });

  it('leaves retry ownership in runMediaOcr', async () => {
    const responses = [
      httpResponse({
        status: 503,
        classification: 'retryable_failure',
        body: Buffer.alloc(0),
      }),
      httpResponse({ body: successBody('SAFE TEXT') }),
    ];
    const fake = createTransport(
      async () => responses.shift() ?? httpResponse(),
    );
    const provider = createAmazonRekognitionOcrProvider({
      region: 'us-east-1',
      credentials,
      timeoutMs: 1_000,
      transport: fake.transport,
    });
    const sourceInput = ocrInput();
    const runnerInput = {
      schemaVersion: sourceInput.schemaVersion,
      parserVersion: sourceInput.parserVersion,
      image: sourceInput.image,
      mimeType: sourceInput.mimeType,
      width: sourceInput.width,
      height: sourceInput.height,
    };

    await expect(
      runMediaOcr(provider, runnerInput, { maxAttempts: 2, timeoutMs: 2_000 }),
    ).resolves.toMatchObject({
      status: 'completed',
      attempts: 2,
      output: { text: 'SAFE TEXT' },
      providerIdentifier: 'amazon_rekognition',
      modelIdentifier: '3.0',
    });
    expect(fake.requests).toHaveLength(2);
  });

  it('rejects invalid attempts before transport', async () => {
    const fake = createTransport(async () => httpResponse());
    const provider = createAmazonRekognitionOcrProvider({
      region: 'ap-northeast-1',
      credentials,
      timeoutMs: 2_000,
      transport: fake.transport,
    });

    await expect(
      provider.extractText(ocrInput({ attempt: 4 })),
    ).resolves.toMatchObject({
      status: 'failed',
      failureCode: 'ocr_non_retryable_failure',
      retryable: false,
    });
    expect(fake.requests).toHaveLength(0);
  });

  it('keeps credentials and raw provider details out of failures', async () => {
    const secret = 'secret\ncredential-value';
    const fake = createTransport(async () =>
      httpResponse({
        status: 400,
        classification: 'terminal_failure',
        body: Buffer.from(
          JSON.stringify({ Message: 'raw-provider-sensitive-detail' }),
        ),
      }),
    );
    const provider = createAmazonRekognitionOcrProvider({
      region: 'eu-central-1',
      credentials: { ...credentials, secretAccessKey: secret },
      timeoutMs: 2_000,
      transport: fake.transport,
    });

    const result = await provider.extractText(ocrInput());
    expect(result).toMatchObject({
      status: 'unavailable',
      failureCode: 'ocr_unavailable',
      retryable: true,
    });
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(JSON.stringify(result)).not.toContain(
      'raw-provider-sensitive-detail',
    );
    expect(fake.requests).toHaveLength(0);
  });
});
