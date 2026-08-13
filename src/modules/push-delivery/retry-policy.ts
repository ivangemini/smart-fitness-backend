import type { PushDeliveryResult } from './contracts.js';

export type PushRetryDecision =
  | { action: 'complete' }
  | { action: 'invalidate_device' }
  | { action: 'retry'; delayMs: number; nextAttempt: number }
  | { action: 'stop' };

const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 15 * 60_000;

export function decidePushRetry(
  result: PushDeliveryResult,
  attempt: number,
): PushRetryDecision {
  if (!Number.isInteger(attempt) || attempt < 1) {
    throw new Error('invalid_push_attempt');
  }

  if (result.status === 'delivered') return { action: 'complete' };
  if (result.status === 'invalid_token') return { action: 'invalidate_device' };
  if (result.status === 'permanent_failure') return { action: 'stop' };
  if (attempt >= MAX_ATTEMPTS) return { action: 'stop' };

  const exponent = Math.max(0, attempt - 1);
  return {
    action: 'retry',
    delayMs: Math.min(BASE_DELAY_MS * 2 ** exponent, MAX_DELAY_MS),
    nextAttempt: attempt + 1,
  };
}
