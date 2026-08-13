import { describe, expect, it } from 'vitest';

import { decidePushRetry } from './retry-policy.js';

describe('push retry policy', () => {
  it('retries transient failures with bounded exponential delay', () => {
    expect(
      decidePushRetry({ status: 'retryable_failure', code: 'timeout' }, 1),
    ).toEqual({ action: 'retry', delayMs: 30_000, nextAttempt: 2 });
    expect(
      decidePushRetry({ status: 'retryable_failure', code: 'timeout' }, 4),
    ).toEqual({ action: 'retry', delayMs: 240_000, nextAttempt: 5 });
  });

  it('stops after the final bounded attempt', () => {
    expect(
      decidePushRetry({ status: 'retryable_failure', code: 'timeout' }, 5),
    ).toEqual({ action: 'stop' });
  });

  it('invalidates a dead registration instead of retrying it', () => {
    expect(
      decidePushRetry({ status: 'invalid_token', code: 'unregistered' }, 1),
    ).toEqual({ action: 'invalidate_device' });
  });

  it('completes a delivered notification', () => {
    expect(decidePushRetry({ status: 'delivered' }, 1)).toEqual({
      action: 'complete',
    });
  });
});
