import { describe, expect, it } from 'vitest';

import {
  ProviderHttpTransportError,
  type ProviderHttpRequest,
  type ProviderHttpResponse,
  type ProviderHttpTransport,
} from '../provider-http/index.js';
import {
  ResendPasswordResetRuntimeError,
  createResendPasswordResetDelivery,
} from './runtime.js';

const deliveryRequest = () => ({
  email: 'user@example.com',
  token: 'A'.repeat(43),
  expiresAt: new Date('2026-08-03T08:00:00.000Z'),
});

const rateLimit = (
  retryAfterMs: number | null = null,
): ProviderHttpResponse['rateLimit'] => ({
  retryAfterMs,
  remaining: null,
  resetAt: null,
});

const response = (
  status: number,
  body: unknown,
  options: Partial<ProviderHttpResponse> = {},
): ProviderHttpResponse => ({
  status,
  classification:
    status >= 200 && status <= 299
      ? 'success'
      : [408, 425, 429, 500, 502, 503, 504].includes(status)
        ? 'retryable_failure'
        : 'terminal_failure',
  contentType: 'application/json',
  body: Buffer.from(
    typeof body === 'string' ? body : JSON.stringify(body),
    'utf8',
  ),
  rateLimit: rateLimit(),
  ...options,
});

class FakeTransport implements ProviderHttpTransport {
  readonly requests: ProviderHttpRequest[] = [];

  constructor(private readonly outcomes: Array<ProviderHttpResponse | Error>) {}

  async request(input: ProviderHttpRequest): Promise<ProviderHttpResponse> {
    const recorded: ProviderHttpRequest = { ...input };
    if (input.headers) recorded.headers = { ...input.headers };
    if (input.body) recorded.body = Buffer.from(input.body);
    this.requests.push(recorded);

    const outcome = this.outcomes.shift();
    if (!outcome) throw new Error('Missing fake transport outcome');
    if (outcome instanceof Error) throw outcome;
    return outcome;
  }
}

const createDelivery = (
  transport: ProviderHttpTransport,
  overrides: Partial<
    Parameters<typeof createResendPasswordResetDelivery>[0]
  > = {},
) =>
  createResendPasswordResetDelivery({
    apiKey: 're_test_runtime_key',
    fromAddress: 'security@example.com',
    appLinkBaseUrl: 'https://app.example.com/auth/reset-password',
    timeoutMs: 2_000,
    maxAttempts: 3,
    transport,
    sleep: async () => {},
    ...overrides,
  });

const expectConstantRuntimeError = async (
  operation: Promise<unknown>,
  sensitive: string[] = [],
): Promise<void> => {
  try {
    await operation;
    throw new Error('Expected Resend runtime error');
  } catch (error) {
    expect(error).toBeInstanceOf(ResendPasswordResetRuntimeError);
    expect(String(error)).toBe(
      'ResendPasswordResetRuntimeError: Password reset delivery failed',
    );
    for (const value of sensitive) {
      expect(String(error)).not.toContain(value);
      expect(JSON.stringify(error)).not.toContain(value);
    }
  }
};

describe('Resend password reset runtime', () => {
  it('performs one bounded request and accepts only exact JSON success', async () => {
    const transport = new FakeTransport([
      response(200, { id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' }),
    ]);
    const delivery = createDelivery(transport);

    await expect(delivery.send(deliveryRequest())).resolves.toBeUndefined();
    expect(delivery.enabled).toBe(true);
    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0]).toMatchObject({
      method: 'POST',
      url: 'https://api.resend.com/emails',
      timeoutMs: 2_000,
      maxResponseBytes: 16 * 1024,
    });
    expect(transport.requests[0]?.headers).toMatchObject({
      authorization: 'Bearer re_test_runtime_key',
      'content-type': 'application/json',
      'user-agent': 'smart-fitness-backend/password-reset',
    });
  });

  it('retries rate limiting with the same request identity and bounded delay', async () => {
    const transport = new FakeTransport([
      response(
        429,
        {
          name: 'rate_limit_exceeded',
          message: 'private provider detail',
          statusCode: 429,
        },
        { rateLimit: rateLimit(45_000) },
      ),
      response(200, { id: 'message-id' }),
    ]);
    const delays: number[] = [];
    const delivery = createDelivery(transport, {
      sleep: async (delayMs) => {
        delays.push(delayMs);
      },
    });

    await expect(delivery.send(deliveryRequest())).resolves.toBeUndefined();
    expect(delays).toEqual([30_000]);
    expect(transport.requests).toHaveLength(2);
    expect(transport.requests[0]?.headers?.['idempotency-key']).toBe(
      transport.requests[1]?.headers?.['idempotency-key'],
    );
    expect(transport.requests[0]?.body).toEqual(transport.requests[1]?.body);
  });

  it('retries concurrent idempotency and transient infrastructure outcomes', async () => {
    const transport = new FakeTransport([
      response(409, {
        name: 'concurrent_idempotent_requests',
        message: 'private provider detail',
        statusCode: 409,
      }),
      new ProviderHttpTransportError('network_error'),
      response(500, {
        name: 'internal_server_error',
        message: 'private provider detail',
        statusCode: 500,
      }),
    ]);
    const delays: number[] = [];
    const delivery = createDelivery(transport, {
      maxAttempts: 3,
      sleep: async (delayMs) => {
        delays.push(delayMs);
      },
    });

    await expectConstantRuntimeError(delivery.send(deliveryRequest()), [
      'private provider detail',
      're_test_runtime_key',
      'user@example.com',
      'A'.repeat(43),
    ]);
    expect(transport.requests).toHaveLength(3);
    expect(delays).toEqual([250, 1_000]);
  });

  it('retries timeout and then returns a later idempotent success', async () => {
    const transport = new FakeTransport([
      new ProviderHttpTransportError('timeout'),
      response(200, { id: 'message-id' }),
    ]);
    const delivery = createDelivery(transport);

    await expect(delivery.send(deliveryRequest())).resolves.toBeUndefined();
    expect(transport.requests).toHaveLength(2);
  });

  it('does not retry terminal provider error classes', async () => {
    const cases: Array<[number, string]> = [
      [400, 'validation_error'],
      [401, 'missing_api_key'],
      [403, 'invalid_api_key'],
      [409, 'invalid_idempotent_request'],
      [422, 'invalid_from_address'],
      [429, 'daily_quota_exceeded'],
      [429, 'monthly_quota_exceeded'],
      [451, 'security_error'],
    ];

    for (const [status, name] of cases) {
      const transport = new FakeTransport([
        response(status, {
          name,
          message: 'provider message must remain private',
          statusCode: status,
        }),
      ]);
      await expectConstantRuntimeError(
        createDelivery(transport).send(deliveryRequest()),
        ['provider message must remain private', 're_test_runtime_key'],
      );
      expect(transport.requests).toHaveLength(1);
    }
  });

  it('fails closed on malformed success, wrong media type, and cancellation', async () => {
    const cases: Array<ProviderHttpResponse | Error> = [
      response(200, { id: 'ok', extra: true }),
      response(200, { id: 'ok' }, { contentType: 'text/plain' }),
      new ProviderHttpTransportError('cancelled'),
    ];

    for (const outcome of cases) {
      const transport = new FakeTransport([outcome]);
      await expectConstantRuntimeError(
        createDelivery(transport).send(deliveryRequest()),
      );
      expect(transport.requests).toHaveLength(1);
    }
  });

  it('fails closed on unknown or status-mismatched provider error identifiers', async () => {
    for (const body of [
      {
        name: 'unknown_provider_error',
        message: 'private',
        statusCode: 409,
      },
      {
        name: 'concurrent_idempotent_requests',
        message: 'private',
        statusCode: 500,
      },
      '{',
    ]) {
      const transport = new FakeTransport([response(409, body)]);
      await expectConstantRuntimeError(
        createDelivery(transport).send(deliveryRequest()),
      );
      expect(transport.requests).toHaveLength(1);
    }
  });

  it('rejects invalid runtime bounds before constructing a delivery', () => {
    const transport = new FakeTransport([]);
    for (const override of [
      { timeoutMs: 99 },
      { timeoutMs: 30_001 },
      { maxAttempts: 0 },
      { maxAttempts: 4 },
      { maxAttempts: 1.5 },
    ]) {
      expect(() => createDelivery(transport, override)).toThrow(
        'Password reset delivery failed',
      );
    }
  });

  it('does not reflect invalid request secrets through runtime failures', async () => {
    const secret = 're_secret\nvalue';
    const delivery = createDelivery(new FakeTransport([]), { apiKey: secret });

    await expectConstantRuntimeError(delivery.send(deliveryRequest()), [
      secret,
      'user@example.com',
      'A'.repeat(43),
      'https://app.example.com/auth/reset-password',
    ]);
  });
});
