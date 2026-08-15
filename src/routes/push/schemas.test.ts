import { describe, expect, it } from 'vitest';

import { pushRegistrationBodySchema } from './schemas.js';

describe('pushRegistrationBodySchema', () => {
  it('accepts APNs only for iOS and FCM only for Android', () => {
    expect(
      pushRegistrationBodySchema.parse({
        platform: 'ios',
        provider: 'apns',
        token: 'abcdefghijklmnop',
      }),
    ).toMatchObject({ platform: 'ios', provider: 'apns' });

    expect(
      pushRegistrationBodySchema.parse({
        platform: 'android',
        provider: 'fcm',
        token: 'abcdefghijklmnop',
      }),
    ).toMatchObject({ platform: 'android', provider: 'fcm' });
  });

  it('rejects platform/provider mismatches at the route boundary', () => {
    expect(() =>
      pushRegistrationBodySchema.parse({
        platform: 'ios',
        provider: 'fcm',
        token: 'abcdefghijklmnop',
      }),
    ).toThrow();

    expect(() =>
      pushRegistrationBodySchema.parse({
        platform: 'android',
        provider: 'apns',
        token: 'abcdefghijklmnop',
      }),
    ).toThrow();
  });

  it('rejects malformed registration payloads', () => {
    expect(() =>
      pushRegistrationBodySchema.parse({
        platform: 'ios',
        provider: 'apns',
        token: 'short',
      }),
    ).toThrow();
  });

  it('rejects client-selected device identifiers', () => {
    expect(() =>
      pushRegistrationBodySchema.parse({
        deviceId: 'other-authenticated-device',
        platform: 'ios',
        provider: 'apns',
        token: 'abcdefghijklmnop',
      }),
    ).toThrow();
  });
});
