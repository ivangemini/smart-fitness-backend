import { describe, expect, it } from 'vitest';

import type {
  PushDeliveryTransport,
  PushDeviceRegistration,
} from './contracts.js';
import { deliverPushMessage } from './planner.js';

const ios: PushDeviceRegistration = {
  userId: 'user-1',
  deviceId: 'ios-1',
  platform: 'ios',
  provider: 'apns',
  token: '0123456789abcdef',
};

const android: PushDeviceRegistration = {
  userId: 'user-1',
  deviceId: 'android-1',
  platform: 'android',
  provider: 'fcm',
  token: 'fedcba9876543210',
};

describe('push delivery planner', () => {
  it('routes each device only to its declared provider', async () => {
    const apns: PushDeliveryTransport = {
      provider: 'apns',
      async send() {
        return { status: 'delivered' };
      },
    };
    const fcm: PushDeliveryTransport = {
      provider: 'fcm',
      async send() {
        return { status: 'invalid_token', code: 'unregistered' };
      },
    };

    const result = await deliverPushMessage(
      [ios, android],
      new Map([
        ['apns', apns],
        ['fcm', fcm],
      ]),
      {
        idempotencyKey: 'msg-1',
        userId: 'user-1',
        title: 'A',
        body: 'B',
      },
    );

    expect(result.delivered).toBe(1);
    expect(result.invalidTokens).toEqual(['android-1']);
    expect(result.attempts).toHaveLength(2);
  });

  it('never sends another user registration', async () => {
    const apns: PushDeliveryTransport = {
      provider: 'apns',
      async send() {
        return { status: 'delivered' };
      },
    };

    const result = await deliverPushMessage(
      [{ ...ios, userId: 'other-user' }],
      new Map([['apns', apns]]),
      {
        idempotencyKey: 'msg-1',
        userId: 'user-1',
        title: 'A',
        body: 'B',
      },
    );

    expect(result.attempts).toEqual([]);
    expect(result.delivered).toBe(0);
  });

  it('fails closed when a provider transport is missing', async () => {
    const result = await deliverPushMessage(
      [ios],
      new Map(),
      {
        idempotencyKey: 'msg-1',
        userId: 'user-1',
        title: 'A',
        body: 'B',
      },
    );

    expect(result.permanentFailures).toBe(1);
    expect(result.attempts[0]?.result).toEqual({
      status: 'permanent_failure',
      code: 'provider_unavailable',
    });
  });
});
