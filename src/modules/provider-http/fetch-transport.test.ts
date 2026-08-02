import { describe, expect, it, vi } from 'vitest';

import {
  FetchProviderHttpTransport,
  type ProviderFetch,
} from './fetch-transport.js';
import {
  ProviderHttpTransportError,
  type ProviderHttpRequest,
} from './contracts.js';

const request = (
  overrides: Partial<ProviderHttpRequest> = {},
): ProviderHttpRequest => ({
  method: 'POST',
  url: 'https://provider.example/v1/analyze',
  headers: {
    authorization: 'Bearer private-api-key',
    'content-type': 'application/json',
  },
  body: Buffer.from('{"input":"bounded"}'),
  timeoutMs: 500,
  maxResponseBytes: 1024,
  ...overrides,
});

const fetchStub = (implementation: ProviderFetch): ProviderFetch =>
  vi.fn(implementation) as unknown as ProviderFetch;

const expectTransportError = async (
  promise: Promise<unknown>,
  code: ProviderHttpTransportError['code'],
  retryable: boolean,
): Promise<ProviderHttpTransportError> => {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ProviderHttpTransportError);
  expect(caught).toMatchObject({ code, retryable });
  return caught as ProviderHttpTransportError;
};

describe('FetchProviderHttpTransport', () => {
  it('returns bounded success data and blocks automatic redirects', async () => {
    const fetchImpl = fetchStub(async (target, init) => {
      expect(String(target)).toBe('https://provider.example/v1/analyze');
      expect(init).toMatchObject({
        method: 'POST',
        redirect: 'manual',
        cache: 'no-store',
        credentials: 'omit',
      });
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer private-api-key');
      expect(headers.get('accept-encoding')).toBe('identity');
      return new Response('{"ok":true}', {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'content-length': '11',
        },
      });
    });
    const transport = new FetchProviderHttpTransport(fetchImpl, () => 1000);

    await expect(transport.request(request())).resolves.toEqual({
      status: 200,
      classification: 'success',
      contentType: 'application/json',
      body: Buffer.from('{"ok":true}'),
      rateLimit: {
        retryAfterMs: null,
        remaining: null,
        resetAt: null,
      },
    });
  });

  it('classifies rate-limited and retryable server responses', async () => {
    const fetchImpl = fetchStub(
      async () =>
        new Response('{"error":"busy"}', {
          status: 429,
          headers: {
            'content-type': 'application/json',
            'retry-after': '3',
            'ratelimit-remaining': '0',
          },
        }),
    );
    const transport = new FetchProviderHttpTransport(fetchImpl, () => 1000);

    const response = await transport.request(request());

    expect(response).toMatchObject({
      status: 429,
      classification: 'retryable_failure',
      rateLimit: { retryAfterMs: 3000, remaining: 0 },
    });
    expect(response.body.toString()).toBe('{"error":"busy"}');
  });

  it('classifies terminal client and redirect responses without following them', async () => {
    const responses = [
      new Response('unauthorized', { status: 401 }),
      new Response(null, {
        status: 302,
        headers: { location: 'https://other.example' },
      }),
    ];
    const transport = new FetchProviderHttpTransport(
      fetchStub(async () => responses.shift() as Response),
    );

    await expect(transport.request(request())).resolves.toMatchObject({
      status: 401,
      classification: 'terminal_failure',
    });
    await expect(transport.request(request())).resolves.toMatchObject({
      status: 302,
      classification: 'terminal_failure',
    });
  });

  it('rejects a declared response larger than the configured bound', async () => {
    const transport = new FetchProviderHttpTransport(
      fetchStub(
        async () =>
          new Response('x', {
            status: 200,
            headers: { 'content-length': '6' },
          }),
      ),
    );

    await expectTransportError(
      transport.request(request({ maxResponseBytes: 5 })),
      'response_too_large',
      false,
    );
  });

  it('rejects a streamed response that exceeds the configured bound', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(Uint8Array.from([1, 2, 3]));
        controller.enqueue(Uint8Array.from([4, 5, 6]));
        controller.close();
      },
    });
    const transport = new FetchProviderHttpTransport(
      fetchStub(async () => new Response(stream, { status: 200 })),
    );

    await expectTransportError(
      transport.request(request({ maxResponseBytes: 5 })),
      'response_too_large',
      false,
    );
  });

  it('rejects malformed response metadata', async () => {
    const transport = new FetchProviderHttpTransport(
      fetchStub(
        async () =>
          new Response('ok', {
            status: 200,
            headers: { 'content-length': 'unknown' },
          }),
      ),
    );

    await expectTransportError(
      transport.request(request()),
      'invalid_response',
      false,
    );
  });

  it('maps bounded timeout without exposing the rejected error', async () => {
    const fetchImpl = fetchStub(
      async (_target, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () =>
              reject(new Error('private-api-key provider.example raw body')),
            { once: true },
          );
        }),
    );
    const transport = new FetchProviderHttpTransport(fetchImpl);

    const error = await expectTransportError(
      transport.request(request({ timeoutMs: 100 })),
      'timeout',
      true,
    );
    expect(JSON.stringify(error)).not.toMatch(
      /private-api-key|provider\.example|raw body/u,
    );
    expect(error.message).toBe('External provider transport failed');
  });

  it('maps external cancellation before and during the request', async () => {
    const preAborted = new AbortController();
    preAborted.abort();
    const fetchImpl = fetchStub(
      async (_target, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new Error('cancelled provider payload')),
            { once: true },
          );
        }),
    );
    const transport = new FetchProviderHttpTransport(fetchImpl);

    await expectTransportError(
      transport.request(request({ signal: preAborted.signal })),
      'cancelled',
      false,
    );
    expect(fetchImpl).not.toHaveBeenCalled();

    const controller = new AbortController();
    const pending = transport.request(request({ signal: controller.signal }));
    controller.abort();
    await expectTransportError(pending, 'cancelled', false);
  });

  it('maps network errors to one redacted retryable failure', async () => {
    const transport = new FetchProviderHttpTransport(
      fetchStub(async () => {
        throw new Error(
          'https://provider.example private-api-key response body',
        );
      }),
    );

    const error = await expectTransportError(
      transport.request(request()),
      'network_error',
      true,
    );
    expect(error.message).toBe('External provider transport failed');
    expect(JSON.stringify(error)).not.toMatch(
      /provider\.example|private-api-key|response body/u,
    );
  });

  it('rejects unsafe or unbounded requests before fetch', async () => {
    const fetchImpl = fetchStub(async () => new Response('must not run'));
    const transport = new FetchProviderHttpTransport(fetchImpl);
    const invalidRequests: ProviderHttpRequest[] = [
      request({ url: 'http://provider.example/v1/analyze' }),
      request({ url: 'https://user:pass@provider.example/v1/analyze' }),
      request({ url: 'https://provider.example/v1/analyze#fragment' }),
      request({ timeoutMs: 99 }),
      request({ timeoutMs: 30_001 }),
      request({ maxResponseBytes: 0 }),
      request({ maxResponseBytes: 4 * 1024 * 1024 + 1 }),
      request({ method: 'GET', body: Buffer.from('not allowed') }),
      request({ headers: { 'x-invalid': 'line\r\nbreak' } }),
      request({ headers: { host: 'other.example' } }),
      request({ body: Buffer.alloc(16 * 1024 * 1024 + 1) }),
    ];

    for (const invalid of invalidRequests) {
      await expectTransportError(
        transport.request(invalid),
        'invalid_request',
        false,
      );
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
