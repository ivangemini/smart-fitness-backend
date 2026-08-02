import { describe, expect, it } from 'vitest';

import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  type MediaClassifierInput,
  type MediaProviderCallContext,
} from '../media-moderation/contracts.js';
import {
  ProviderHttpCircuitBreaker,
  ProviderHttpTransportError,
  type ProviderHttpRequest,
  type ProviderHttpResponse,
  type ProviderHttpTransport,
} from '../provider-http/index.js';
import { createAmazonRekognitionClassifierProvider } from './classifier-provider.js';

const classifierInput = (
  overrides: Partial<MediaClassifierInput> = {},
): MediaClassifierInput => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
  policyVersion: MEDIA_MODERATION_POLICY_VERSION,
  assetType: 'avatar',
  image: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  mimeType: 'image/jpeg',
  width: 1,
  height: 1,
  attempt: 1,
  ...overrides,
});

const callContext = (
  overrides: Partial<MediaProviderCallContext> = {},
): MediaProviderCallContext => ({
  signal: new AbortController().signal,
  attempt: 1,
  timeoutMs: 2_000,
  ...overrides,
});

const httpResponse = (
  overrides: Partial<ProviderHttpResponse> = {},
): ProviderHttpResponse => ({
  status: 200,
  classification: 'success',
  contentType: 'application/x-amz-json-1.1',
  body: Buffer.from(
    JSON.stringify({
      ModerationLabels: [],
      ModerationModelVersion: '7.0',
    }),
    'utf8',
  ),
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

describe('Amazon Rekognition classifier provider', () => {
  it('performs one signed bounded request and returns bounded metadata', async () => {
    const fake = createTransport(async () =>
      httpResponse({
        body: Buffer.from(
          JSON.stringify({
            ModerationLabels: [
              {
                Confidence: 96,
                Name: 'Explicit',
                ParentName: '',
                TaxonomyLevel: 1,
              },
            ],
            ModerationModelVersion: '7.0',
          }),
        ),
      }),
    );
    const ticks = [1_000, 1_123];
    const provider = createAmazonRekognitionClassifierProvider({
      region: 'eu-central-1',
      credentials,
      transport: fake.transport,
      now: () => new Date('2026-08-02T12:34:56.000Z'),
      nowMs: () => ticks.shift() ?? 1_123,
    });

    const result = await provider.classifyImage(
      classifierInput(),
      callContext(),
    );

    expect(result).toEqual({
      ok: true,
      value: {
        schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
        parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
        policyVersion: MEDIA_MODERATION_POLICY_VERSION,
        categories: [
          {
            category: 'sexual_explicit',
            confidence: 'high',
            severity: 'critical',
          },
        ],
        fitnessContexts: [],
        riskContexts: ['erotic_context'],
      },
      metadata: {
        provider: 'amazon_rekognition',
        model: '7.0',
        parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
        policyVersion: MEDIA_MODERATION_POLICY_VERSION,
        latencyMs: 123,
        attempt: 1,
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
    expect(fake.requests[0]?.headers?.authorization).toContain(
      '/eu-central-1/rekognition/aws4_request',
    );
    expect(fake.requests[0]?.headers?.authorization).not.toContain(
      credentials.secretAccessKey,
    );
  });

  it('promotes Rekognition throughput errors for circuit accounting', async () => {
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
        rateLimit: {
          retryAfterMs: 600_000,
          remaining: 0,
          resetAt: null,
        },
      }),
    );
    const circuitBreaker = new ProviderHttpCircuitBreaker({
      failureThreshold: 1,
      openMs: 1_000,
      now: () => 10_000,
    });
    const provider = createAmazonRekognitionClassifierProvider({
      region: 'eu-west-1',
      credentials,
      transport: fake.transport,
      circuitBreaker,
    });

    await expect(
      provider.classifyImage(classifierInput(), callContext()),
    ).resolves.toEqual({
      ok: false,
      reason: 'rate_limited',
      retryable: true,
      retryAfterMs: 300_000,
    });
    await expect(
      provider.classifyImage(classifierInput(), callContext()),
    ).resolves.toEqual({
      ok: false,
      reason: 'circuit_open',
      retryable: true,
      retryAfterMs: 1_000,
    });
    expect(fake.requests).toHaveLength(1);
  });

  it('maps standard retryable and terminal HTTP outcomes without retrying', async () => {
    const responses = [
      httpResponse({
        status: 503,
        classification: 'retryable_failure',
        body: Buffer.alloc(0),
        rateLimit: { retryAfterMs: 2_500, remaining: null, resetAt: null },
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
    const provider = createAmazonRekognitionClassifierProvider({
      region: 'eu-west-2',
      credentials,
      transport: fake.transport,
    });

    await expect(
      provider.classifyImage(classifierInput(), callContext()),
    ).resolves.toEqual({
      ok: false,
      reason: 'network_error',
      retryable: true,
      retryAfterMs: 2_500,
    });
    await expect(
      provider.classifyImage(classifierInput(), callContext()),
    ).resolves.toEqual({
      ok: false,
      reason: 'provider_rejected',
      retryable: false,
    });
    expect(fake.requests).toHaveLength(2);
  });

  it('maps HTTP 429 to a bounded rate-limit failure', async () => {
    const fake = createTransport(async () =>
      httpResponse({
        status: 429,
        classification: 'retryable_failure',
        body: Buffer.alloc(0),
        rateLimit: { retryAfterMs: 45_000, remaining: 0, resetAt: null },
      }),
    );
    const provider = createAmazonRekognitionClassifierProvider({
      region: 'us-east-1',
      credentials,
      transport: fake.transport,
    });

    await expect(
      provider.classifyImage(classifierInput(), callContext()),
    ).resolves.toEqual({
      ok: false,
      reason: 'rate_limited',
      retryable: true,
      retryAfterMs: 45_000,
    });
  });

  it('maps transport errors into the existing provider failure contract', async () => {
    const cases = [
      ['cancelled', 'cancelled', false],
      ['timeout', 'timeout', true],
      ['network_error', 'network_error', true],
      ['response_too_large', 'invalid_response', false],
      ['invalid_response', 'invalid_response', false],
      ['invalid_request', 'classifier_unavailable', false],
    ] as const;

    for (const [code, reason, retryable] of cases) {
      const fake = createTransport(async () => {
        throw new ProviderHttpTransportError(code);
      });
      const provider = createAmazonRekognitionClassifierProvider({
        region: 'us-west-2',
        credentials,
        transport: fake.transport,
      });
      await expect(
        provider.classifyImage(classifierInput(), callContext()),
      ).resolves.toEqual({ ok: false, reason, retryable });
      expect(fake.requests).toHaveLength(1);
    }
  });

  it('fails closed for malformed success responses and model drift', async () => {
    const responses = [
      httpResponse({ contentType: 'text/plain' }),
      httpResponse({ body: Buffer.from('{not-json') }),
      httpResponse({
        body: Buffer.from(
          JSON.stringify({
            ModerationLabels: [],
            ModerationModelVersion: '8.0',
          }),
        ),
      }),
    ];
    const fake = createTransport(
      async () => responses.shift() ?? httpResponse(),
    );
    const provider = createAmazonRekognitionClassifierProvider({
      region: 'ap-southeast-1',
      credentials,
      transport: fake.transport,
    });

    for (let index = 0; index < 3; index += 1) {
      await expect(
        provider.classifyImage(classifierInput(), callContext()),
      ).resolves.toEqual({
        ok: false,
        reason: 'invalid_response',
        retryable: false,
      });
    }
  });

  it('short-circuits cancelled and inconsistent call contexts', async () => {
    const fake = createTransport(async () => httpResponse());
    const provider = createAmazonRekognitionClassifierProvider({
      region: 'ap-northeast-1',
      credentials,
      transport: fake.transport,
    });
    const controller = new AbortController();
    controller.abort();

    await expect(
      provider.classifyImage(
        classifierInput(),
        callContext({ signal: controller.signal }),
      ),
    ).resolves.toEqual({
      ok: false,
      reason: 'cancelled',
      retryable: false,
    });
    await expect(
      provider.classifyImage(
        classifierInput({ attempt: 2 }),
        callContext({ attempt: 1 }),
      ),
    ).resolves.toEqual({
      ok: false,
      reason: 'provider_rejected',
      retryable: false,
    });
    expect(fake.requests).toHaveLength(0);
  });

  it('keeps credential and provider payload details out of failures', async () => {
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
    const provider = createAmazonRekognitionClassifierProvider({
      region: 'eu-central-1',
      credentials: { ...credentials, secretAccessKey: secret },
      transport: fake.transport,
    });

    const result = await provider.classifyImage(
      classifierInput(),
      callContext(),
    );
    expect(result).toEqual({
      ok: false,
      reason: 'classifier_unavailable',
      retryable: false,
    });
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(JSON.stringify(result)).not.toContain(
      'raw-provider-sensitive-detail',
    );
    expect(fake.requests).toHaveLength(0);
  });
});
