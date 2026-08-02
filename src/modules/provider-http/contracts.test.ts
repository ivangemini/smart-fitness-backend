import { describe, expect, it } from 'vitest';

import {
  ProviderHttpTransportError,
  classifyProviderHttpStatus,
} from './contracts.js';

describe('provider HTTP status classification', () => {
  it('classifies success, bounded retryable failures, and terminal failures', () => {
    for (const status of [200, 201, 204, 299]) {
      expect(classifyProviderHttpStatus(status)).toBe('success');
    }
    for (const status of [408, 425, 429, 500, 502, 503, 504]) {
      expect(classifyProviderHttpStatus(status)).toBe('retryable_failure');
    }
    for (const status of [300, 400, 401, 403, 404, 409, 422, 501, 505]) {
      expect(classifyProviderHttpStatus(status)).toBe('terminal_failure');
    }
  });

  it('rejects status values outside the strict HTTP response range', () => {
    for (const status of [0, 199, 600, Number.NaN, 200.5]) {
      expect(() => classifyProviderHttpStatus(status)).toThrow(
        ProviderHttpTransportError,
      );
    }
  });
});
