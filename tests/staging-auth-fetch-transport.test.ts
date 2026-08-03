import { describe, expect, it, vi } from 'vitest';

import { createStagingAuthFetchTransport } from '../src/operations/staging-auth-fetch-transport.js';

const request = {
  method: 'POST' as const,
  url: 'https://staging-api.example.test/v1/auth/register',
  timeoutMs: 1_000,
  headers: { 'x-staging-test': 'bounded' },
  body: { email: 'synthetic@example.test' },
  captureJson: true,
};

describe('staging auth fetch transport', () => {
  it('sends one bounded no-redirect request and parses captured JSON', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    const transport = createStagingAuthFetchTransport(fetchImpl);

    await expect(transport(request)).resolves.toEqual({
      status: 200,
      body: { success: true },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(request.url);
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      headers: {
        'x-staging-test': 'bounded',
        'content-type': 'application/json',
      },
      body: JSON.stringify(request.body),
      signal: expect.any(AbortSignal),
    });
  });

  it('rejects a declared oversized auth response before retaining its body', async () => {
    const secret = `token=${'x'.repeat(64)}`;
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ secret }), {
          status: 200,
          headers: { 'content-length': String(128 * 1024 + 1) },
        }),
    );
    const transport = createStagingAuthFetchTransport(fetchImpl);

    await expect(transport(request)).rejects.toThrow(
      'Staging auth response is invalid',
    );
  });

  it('does not parse response bodies when capture is disabled', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('not-json-and-not-retained', { status: 401 }),
    );
    const transport = createStagingAuthFetchTransport(fetchImpl);

    await expect(
      transport({ ...request, captureJson: false }),
    ).resolves.toEqual({ status: 401 });
  });
});
