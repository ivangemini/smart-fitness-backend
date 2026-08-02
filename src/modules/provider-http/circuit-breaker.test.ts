import { describe, expect, it, vi } from 'vitest';

import {
  ProviderHttpCircuitBreaker,
  type ProviderHttpCircuitSnapshot,
} from './circuit-breaker.js';
import {
  ProviderHttpTransportError,
  type ProviderHttpResponse,
} from './contracts.js';

const response = (
  classification: ProviderHttpResponse['classification'],
): ProviderHttpResponse => ({
  status:
    classification === 'success'
      ? 200
      : classification === 'retryable_failure'
        ? 503
        : 400,
  classification,
  contentType: 'application/json',
  body: Buffer.alloc(0),
  rateLimit: { retryAfterMs: null, remaining: null, resetAt: null },
});

const expectCircuitOpen = async (promise: Promise<unknown>): Promise<void> => {
  await expect(promise).rejects.toMatchObject({
    code: 'circuit_open',
    retryable: true,
  });
};

describe('ProviderHttpCircuitBreaker', () => {
  it('opens after the bounded retryable failure threshold', async () => {
    let now = 1000;
    const breaker = new ProviderHttpCircuitBreaker({
      failureThreshold: 2,
      openMs: 5000,
      now: () => now,
    });
    const operation = vi.fn(async () => response('retryable_failure'));

    await breaker.execute(operation);
    expect(breaker.snapshot()).toEqual({
      state: 'closed',
      consecutiveFailures: 1,
      retryAfterMs: 0,
    });
    await breaker.execute(operation);
    expect(breaker.snapshot()).toEqual({
      state: 'open',
      consecutiveFailures: 2,
      retryAfterMs: 5000,
    });
    await expectCircuitOpen(breaker.execute(operation));
    expect(operation).toHaveBeenCalledTimes(2);

    now += 1000;
    expect(breaker.snapshot().retryAfterMs).toBe(4000);
  });

  it('counts retryable transport errors without exposing their cause', async () => {
    const breaker = new ProviderHttpCircuitBreaker({
      failureThreshold: 1,
      openMs: 1000,
    });

    await expect(
      breaker.execute(async () => {
        throw new ProviderHttpTransportError('timeout');
      }),
    ).rejects.toMatchObject({ code: 'timeout', retryable: true });
    expect(breaker.snapshot().state).toBe('open');
  });

  it('does not hide terminal provider responses or count them as outages', async () => {
    const breaker = new ProviderHttpCircuitBreaker({
      failureThreshold: 2,
      openMs: 1000,
    });

    await breaker.execute(async () => response('retryable_failure'));
    await expect(
      breaker.execute(async () => response('terminal_failure')),
    ).resolves.toMatchObject({ classification: 'terminal_failure' });
    expect(breaker.snapshot()).toEqual({
      state: 'closed',
      consecutiveFailures: 0,
      retryAfterMs: 0,
    });
  });

  it('allows one half-open probe and closes after success', async () => {
    let now = 1000;
    const breaker = new ProviderHttpCircuitBreaker({
      failureThreshold: 1,
      openMs: 1000,
      now: () => now,
    });
    await breaker.execute(async () => response('retryable_failure'));
    now = 2000;
    expect(breaker.snapshot().state).toBe('half_open');

    let resolveProbe: ((value: ProviderHttpResponse) => void) | undefined;
    const probe = breaker.execute(
      async () =>
        new Promise<ProviderHttpResponse>((resolve) => {
          resolveProbe = resolve;
        }),
    );
    await expectCircuitOpen(
      breaker.execute(async () => response('success')),
    );
    resolveProbe?.(response('success'));
    await expect(probe).resolves.toMatchObject({ classification: 'success' });
    expect(breaker.snapshot().state).toBe('closed');
  });

  it('reopens after a retryable half-open probe failure', async () => {
    let now = 1000;
    const breaker = new ProviderHttpCircuitBreaker({
      failureThreshold: 1,
      openMs: 2000,
      now: () => now,
    });
    await breaker.execute(async () => response('retryable_failure'));
    now = 3000;

    await breaker.execute(async () => response('retryable_failure'));
    expect(breaker.snapshot()).toEqual({
      state: 'open',
      consecutiveFailures: 1,
      retryAfterMs: 2000,
    });
  });

  it('keeps snapshots privacy-safe and options bounded', () => {
    const invalidOptions = [
      { failureThreshold: 0, openMs: 1000 },
      { failureThreshold: 11, openMs: 1000 },
      { failureThreshold: 1, openMs: 999 },
      { failureThreshold: 1, openMs: 300_001 },
    ];
    for (const options of invalidOptions) {
      expect(() => new ProviderHttpCircuitBreaker(options)).toThrow(
        ProviderHttpTransportError,
      );
    }

    const snapshot: ProviderHttpCircuitSnapshot =
      new ProviderHttpCircuitBreaker({
        failureThreshold: 1,
        openMs: 1000,
      }).snapshot();
    expect(Object.keys(snapshot).sort()).toEqual([
      'consecutiveFailures',
      'retryAfterMs',
      'state',
    ]);
    expect(JSON.stringify(snapshot)).not.toMatch(
      /provider|endpoint|url|secret|token|key/u,
    );
  });
});
