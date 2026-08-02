import { describe, expect, it } from 'vitest';

import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  type MediaClassifierInput,
} from '../media-moderation/contracts.js';
import {
  ProviderHttpCircuitBreaker,
  ProviderHttpTransportError,
  type ProviderHttpRequest,
  type ProviderHttpResponse,
  type ProviderHttpTransport,
} from '../provider-http/index.js';
import { runMediaClassifier } from '../../services/social-media-moderation/provider-runner.js';
import {
  AmazonRekognitionRuntimeError,
  createAmazonRekognitionClassifierProvider,
} from './classifier-provider.js';
import { AmazonRekognitionEndpointError } from './endpoint.js';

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

const classifierRunInput = (): Omit<MediaClassifierInput, 'attempt'> => ({
  schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
  parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
  policyVersion: MEDIA_MODERATION_POLICY_VERSION,
  assetType: 'avatar',
  image: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  mimeType: 'image/jpeg',
  width: 1,
  height: 1,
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

const sequenceClock = (...values: number[]): (() => number) => {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)] ?? 0;
};

const createProvider = (
  transport: ProviderHttpTransport,
  overrides: Partial<
    Parameters<typeof createAmazonRekognitionClassifierProvider>[0]
  > = {},
) =>
  createAmazonRekognitionClassifierProvider({
    region: 'eu-central-1',
    credentials,
    timeoutMs: 2_000,
    transport,
    now: () => new Date('2026-08-02T12:34:56.000Z'),
    nowMs: sequenceClock(1_000, 1_010),
    ...overrides,
  });

const failure = (
  status: 'unavailable' | 'timeout' | 'retryable_failure' | 'failed',
  failureCode:
    | 'classifier_unavailable'
    | 'classifier_timeout'
    | 'classifier_retry_exhausted'
    | 'classifier_invalid_result'
    | 'classifier_non_retryable_failure',
  retryable: boolean,
  latencyMs = 10,
) => ({
  status,
  failureCode,
  retryable,
  latencyMs,
  provider: 'amazon_rekognition',
});

describe('Amazon Rekognition classifier provider', () => {
  it('performs one signed bounded request and returns provider output', async () => {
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
    const provider = createProvider(fake.transport, {
      nowMs: sequenceClock(1_000, 1_123),
    });

    await expect(provider.classifyImage(classifierInput())).resolves.toEqual({
      status: 'completed',
      provider: 'amazon_rekognition',
      model: '7.0',
      latencyMs: 123,
      output: {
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
    const provider = createProvider(fake.transport, {
      circuitBreaker,
      nowMs: sequenceClock(100, 110, 120, 130),
    });

    await expect(provider.classifyImage(classifierInput())).resolves.toEqual(
      failure('retryable_failure', 'classifier_retry_exhausted', true),
    );
    await expect(provider.classifyImage(classifierInput())).resolves.toEqual(
      failure('retryable_failure', 'classifier_retry_exhausted', true),
    );
    expect(fake.requests).toHaveLength(1);
  });

  it('maps retryable, rate-limited, and terminal HTTP outcomes once', async () => {
    const responses = [
      httpResponse({
        status: 503,
        classification: 'retryable_failure',
        body: Buffer.alloc(0),
      }),
      httpResponse({
        status: 429,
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
    const provider = createProvider(fake.transport, {
      nowMs: sequenceClock(0, 10, 20, 30, 40, 50),
    });

    await expect(provider.classifyImage(classifierInput())).resolves.toEqual(
      failure('retryable_failure', 'classifier_retry_exhausted', true),
    );
    await expect(provider.classifyImage(classifierInput())).resolves.toEqual(
      failure('retryable_failure', 'classifier_retry_exhausted', true),
    );
    await expect(provider.classifyImage(classifierInput())).resolves.toEqual(
      failure('failed', 'classifier_non_retryable_failure', false),
    );
    expect(fake.requests).toHaveLength(3);
  });

  it('maps transport errors into the existing provider result contract', async () => {
    const cases = [
      ['timeout', 'timeout', 'classifier_timeout', true],
      [
        'network_error',
        'retryable_failure',
        'classifier_retry_exhausted',
        true,
      ],
      [
        'circuit_open',
        'retryable_failure',
        'classifier_retry_exhausted',
        true,
      ],
      [
        'cancelled',
        'retryable_failure',
        'classifier_retry_exhausted',
        true,
      ],
      ['response_too_large', 'failed', 'classifier_invalid_result', false],
      ['invalid_response', 'failed', 'classifier_invalid_result', false],
      ['invalid_request', 'unavailable', 'classifier_unavailable', true],
    ] as const;

    for (const [code, status, failureCode, retryable] of cases) {
      const fake = createTransport(async () => {
        throw new ProviderHttpTransportError(code);
      });
      const provider = createProvider(fake.transport);
      await expect(provider.classifyImage(classifierInput())).resolves.toEqual(
        failure(status, failureCode, retryable),
      );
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
    const provider = createProvider(fake.transport, {
      nowMs: sequenceClock(0, 10, 20, 30, 40, 50),
    });

    for (let index = 0; index < 3; index += 1) {
      await expect(provider.classifyImage(classifierInput())).resolves.toEqual(
        failure('failed', 'classifier_invalid_result', false),
      );
    }
  });

  it('rejects invalid attempts without calling the provider', async () => {
    const fake = createTransport(async () => httpResponse());
    const provider = createProvider(fake.transport, {
      nowMs: sequenceClock(0, 10, 20, 30),
    });

    await expect(
      provider.classifyImage(classifierInput({ attempt: 0 })),
    ).resolves.toEqual(
      failure('failed', 'classifier_non_retryable_failure', false),
    );
    await expect(
      provider.classifyImage(classifierInput({ attempt: 4 })),
    ).resolves.toEqual(
      failure('failed', 'classifier_non_retryable_failure', false),
    );
    expect(fake.requests).toHaveLength(0);
  });

  it('validates endpoint and timeout before creating a provider', () => {
    const fake = createTransport(async () => httpResponse());
    expect(() =>
      createProvider(fake.transport, { region: 'ca-central-1' }),
    ).toThrow(AmazonRekognitionEndpointError);
    expect(() => createProvider(fake.transport, { timeoutMs: 99 })).toThrow(
      AmazonRekognitionRuntimeError,
    );
    expect(() => createProvider(fake.transport, { timeoutMs: 30_001 })).toThrow(
      AmazonRekognitionRuntimeError,
    );
    expect(fake.requests).toHaveLength(0);
  });

  it('keeps credentials and provider details out of failures', async () => {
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
    const provider = createProvider(fake.transport, {
      credentials: { ...credentials, secretAccessKey: secret },
    });

    const result = await provider.classifyImage(classifierInput());
    expect(result).toEqual(
      failure('unavailable', 'classifier_unavailable', true),
    );
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(JSON.stringify(result)).not.toContain(
      'raw-provider-sensitive-detail',
    );
    expect(fake.requests).toHaveLength(0);
  });

  it('leaves retry ownership with runMediaClassifier', async () => {
    const responses = [
      httpResponse({
        status: 503,
        classification: 'retryable_failure',
        body: Buffer.alloc(0),
      }),
      httpResponse(),
    ];
    const fake = createTransport(
      async () => responses.shift() ?? httpResponse(),
    );
    const provider = createProvider(fake.transport, {
      timeoutMs: 1_000,
      nowMs: sequenceClock(0, 10, 20, 30),
    });

    await expect(
      runMediaClassifier(provider, classifierRunInput(), {
        maxAttempts: 2,
        timeoutMs: 2_000,
      }),
    ).resolves.toEqual({
      status: 'completed',
      output: {
        schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
        parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
        policyVersion: MEDIA_MODERATION_POLICY_VERSION,
        categories: [],
        fitnessContexts: [],
        riskContexts: [],
      },
      providerIdentifier: 'amazon_rekognition',
      modelIdentifier: '7.0',
      attempts: 2,
      latencyMs: 20,
    });
    expect(fake.requests).toHaveLength(2);
  });
});
