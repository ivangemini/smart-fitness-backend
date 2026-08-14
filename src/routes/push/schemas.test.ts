import { describe, expect, it } from 'vitest';

import { pushRegistrationBodySchema } from './schemas.js';

describe('pushRegistrationBodySchema', () => {
  it('accepts APNs only for iOS and FCM only for Android', () => {
    expect(
      pushRegistrationBodySchema.parse({
        deviceId: 'device-1',
        platform: 'ios',
        provider: 'apns',
        token: 'abcdefghijklmnop',
      }),
    ).toMatchObject({ platform: 'ios', provider: 'apns' });

    expect(
      pushRegistrationBodySchema.parse({
        deviceId: 'device-2',
        platform: 'android',
        provider: 'fcm',
        token: 'abcdefghijklmnop',
      }),
    ).toMatchObject({ platform: 'android', provider: 'fcm' });
  });

  it('rejects platform/provider mismatches at the route boundary', () => {
    expect(() =>
      pushRegistrationBodySchema.parse({
        deviceId: 'device-ios',
        platform: 'ios',
        provider: 'fcm',
        token: 'abcdefghijklmnop',
      }),
    ).toThrow();

    expect(() =>
      pushRegistrationBodySchema.parse({
        deviceId: 'device-android',
        platform: 'android',
        provider: 'apns',
        token: 'abcdefghijklmnop',
      }),
    ).toThrow();
  });

  it('rejects malformed registration payloads', () => {
    expect(() =>
      pushRegistrationBodySchema.parse({
        deviceId: '',
        platform: 'ios',
        provider: 'apns',
        token: 'short',
      }),
    ).toThrow();
  });
});
