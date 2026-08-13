import { describe, expect, it } from 'vitest';

import type { PushDeliveryTransport } from './contracts.js';
import type { PushDeviceRegistration } from './contracts.js';
import { deliverPushMessage } from './planner.js';

const registration: PushDeviceRegistration = {
  userId: 'user-1',
  deviceId: 'ios-1',
  platform: 'ios',
  provider: 'apns',
  token: '0123456789abcdef',
};

const message = {
  idempotencyKey: 'msg-1',
  userId: 'user-1',
  title: 'A',
  body: 'B',
};

describe('push delivery planner', () => {
  it('routes a registration to its declared provider', async () => {
    const transport: PushDeliveryTransport = {
      provider: 'apns',
      async send() {
        return { status: 'delivered' };
      },
    };
    const transports = new Map([['apns' as const, transport]]);

    const result = await deliverPushMessage(
      [registration],
      transports,
      message,
    );

    expect(result.delivered).toBe(1);
    expect(result.attempts).toHaveLength(1);
  });

  it('never sends a registration owned by another user', async () => {
    const transport: PushDeliveryTransport = {
      provider: 'apns',
      async send() {
        return { status: 'delivered' };
      },
    };
    const transports = new Map([['apns' as const, transport]]);

    const result = await deliverPushMessage(
      [{ ...registration, userId: 'other-user' }],
      transports,
      message,
    );

    expect(result.attempts).toEqual([]);
    expect(result.delivered).toBe(0);
  });

  it('fails closed when a provider transport is missing', async () => {
    const result = await deliverPushMessage(
      [registration],
      new Map(),
      message,
    );

    expect(result.permanentFailures).toBe(1);
    expect(result.attempts[0]?.result).toEqual({
      status: 'permanent_failure',
      code: 'provider_unavailable',
    });
  });
});
