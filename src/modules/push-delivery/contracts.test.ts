import { describe, expect, it } from 'vitest';

import {
  redactPushToken,
  validatePushDeviceRegistration,
} from './contracts.js';

describe('push delivery contracts', () => {
  it('normalizes a valid iOS registration', () => {
    expect(
      validatePushDeviceRegistration({
        userId: 'user-1',
        deviceId: 'device-1',
        platform: 'ios',
        provider: 'apns',
        token: ' 0123456789abcdef0123456789abcdef ',
      }),
    ).toEqual({
      userId: 'user-1',
      deviceId: 'device-1',
      platform: 'ios',
      provider: 'apns',
      token: '0123456789abcdef0123456789abcdef',
    });
  });

  it('rejects provider/platform mismatch', () => {
    expect(() =>
      validatePushDeviceRegistration({
        userId: 'user-1',
        deviceId: 'device-1',
        platform: 'android',
        provider: 'apns',
        token: '0123456789abcdef',
      }),
    ).toThrow('invalid_push_provider');
  });

  it('never returns the complete token from redaction', () => {
    const token = '0123456789abcdef0123456789abcdef';
    const redacted = redactPushToken(token);

    expect(redacted).toBe('0123…cdef');
    expect(redacted).not.toContain(token);
  });

  it('fully redacts short token-like strings', () => {
    expect(redactPushToken('12345678')).toBe('[redacted]');
  });
});
