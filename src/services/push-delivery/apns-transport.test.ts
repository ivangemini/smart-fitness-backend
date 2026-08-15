import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

import type { PushDeliveryMessage } from '../../modules/push-delivery/contracts.js';
import {
  ApnsPushDeliveryTransport,
  type ApnsHttpClient,
} from './apns-transport.js';

const privateKey = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
})
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString();

const message: PushDeliveryMessage = {
  idempotencyKey: 'story:reply:1',
  userId: 'user-1',
  title: 'Smart Fitness',
  body: 'You have new Story activity.',
  destination: '/social/story/story-1',
};

const createTransport = (post: ApnsHttpClient['post']) =>
  new ApnsPushDeliveryTransport({
    teamId: 'TEAM123456',
    keyId: 'KEY1234567',
    bundleId: 'com.dzahard28.smartfitnessapp',
    privateKey,
    now: () => new Date('2026-08-15T20:00:00.000Z'),
    httpClient: { post },
  });

describe('ApnsPushDeliveryTransport', () => {
  it('sends an alert over the production APNs contract', async () => {
    const post = vi.fn<ApnsHttpClient['post']>(async () => ({
      status: 200,
      headers: { 'apns-id': 'provider-message-1' },
      body: '',
    }));
    const transport = createTransport(post);
    const expectedBody = JSON.stringify({
      aps: {
        alert: {
          title: 'Smart Fitness',
          body: 'You have new Story activity.',
        },
        sound: 'default',
      },
      destination: '/social/story/story-1',
    });

    await expect(transport.send('a'.repeat(64), message)).resolves.toEqual({
      status: 'delivered',
      providerMessageId: 'provider-message-1',
    });
    expect(post).toHaveBeenCalledWith(
      'https://api.push.apple.com',
      `/3/device/${'a'.repeat(64)}`,
      expect.objectContaining({
        'apns-topic': 'com.dzahard28.smartfitnessapp',
        'apns-push-type': 'alert',
        'apns-priority': '10',
        authorization: expect.stringMatching(/^bearer [^.]+\.[^.]+\.[^.]+$/),
      }),
      expectedBody,
    );
  });

  it('invalidates a token rejected by APNs', async () => {
    const transport = createTransport(async () => ({
      status: 410,
      headers: {},
      body: JSON.stringify({ reason: 'Unregistered' }),
    }));

    await expect(transport.send('a'.repeat(64), message)).resolves.toEqual({
      status: 'invalid_token',
      code: 'unregistered',
    });
  });

  it('maps APNs throttling and server failures to retryable failures', async () => {
    const transport = createTransport(async () => ({
      status: 429,
      headers: {},
      body: JSON.stringify({ reason: 'TooManyRequests' }),
    }));

    await expect(transport.send('a'.repeat(64), message)).resolves.toEqual({
      status: 'retryable_failure',
      code: 'too_many_requests',
    });
  });

  it('rejects oversized payloads before contacting APNs', async () => {
    const post = vi.fn<ApnsHttpClient['post']>();
    const transport = createTransport(post);

    await expect(
      transport.send('a'.repeat(64), { ...message, body: 'x'.repeat(5000) }),
    ).resolves.toEqual({
      status: 'permanent_failure',
      code: 'payload_too_large',
    });
    expect(post).not.toHaveBeenCalled();
  });
});
