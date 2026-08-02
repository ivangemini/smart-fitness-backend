import { describe, expect, it } from 'vitest';

import { parseProviderHttpRateLimit } from './rate-limit.js';

const nowMs = Date.parse('2026-08-02T18:30:00.000Z');

describe('provider HTTP rate-limit parsing', () => {
  it('parses standard retry and remaining metadata', () => {
    const result = parseProviderHttpRateLimit(
      new Headers({
        'retry-after': '3',
        'ratelimit-remaining': '7',
        'ratelimit-reset': '5',
      }),
      nowMs,
    );

    expect(result).toEqual({
      retryAfterMs: 3_000,
      remaining: 7,
      resetAt: new Date(nowMs + 5_000),
    });
  });

  it('parses HTTP-date retry-after and epoch reset', () => {
    const result = parseProviderHttpRateLimit(
      new Headers({
        'retry-after': 'Sun, 02 Aug 2026 18:30:09 GMT',
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': String(Math.trunc((nowMs + 12_000) / 1000)),
      }),
      nowMs,
    );

    expect(result.retryAfterMs).toBe(9_000);
    expect(result.remaining).toBe(0);
    expect(result.resetAt).toEqual(new Date(nowMs + 12_000));
  });

  it('bounds excessive delays to one hour', () => {
    const result = parseProviderHttpRateLimit(
      new Headers({ 'retry-after': '999999' }),
      nowMs,
    );

    expect(result.retryAfterMs).toBe(60 * 60 * 1000);
  });

  it('ignores malformed and past metadata', () => {
    const result = parseProviderHttpRateLimit(
      new Headers({
        'retry-after': 'private provider failure body',
        'ratelimit-remaining': '-1',
        'ratelimit-reset': 'NaN',
        'x-ratelimit-reset': String(Math.trunc((nowMs - 1_000) / 1000)),
      }),
      nowMs,
    );

    expect(result).toEqual({
      retryAfterMs: null,
      remaining: null,
      resetAt: null,
    });
  });
});
