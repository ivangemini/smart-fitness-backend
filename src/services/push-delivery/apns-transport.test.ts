import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

import type { PushDeliveryMessage } from '../../modules/push-delivery/contracts.js';
import {
  ApnsPushDeliveryTransport,
  type ApnsHttpClient,
} from './apns-transport.js';

const privateKey = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
}).private.export({ type: 'pkcs8', format: 'pem' }).toString();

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
    const post = vi.fn(async () => ({
      status: 200,
      headers: { 'apns-id': 'provider-message-1' },
      body: '',
    }));
    const transport = createTransport(post);

    await expect(transport.send('a'.repeat(64), message)).resolves.toEqual({
      status: 'delivered',
      providerMessageId: 'provider-message-1',
    });

    const [origin, path, headers, body] = post.mock.calls[0]!;
    expect(origin).toBe('https://api.push.apple.com');
    expect(path).toBe(`/3/device/${'a'.repeat(64)}`);
    expect(headers).toMatchObject({
      'apns-topic': 'com.dzahard28.smartfitnessapp',
      'apns-push-type': 'alert',
      'apns-priority': '10',
    });
    expect(String(headers.authorization)).toMatch(/^bearer [^.]+\.[^.]+\.[^.]+$/);
    expect(JSON.parse(body)).toEqual({
      aps: {
        alert: {
          title: 'Smart Fitness',
          body: 'You have new Story activity.',
        },
        sound: 'default',
      },
      destination: '/social/story/story-1',
    });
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
    const post = vi.fn();
    const transport = createTransport(post as unknown as ApnsHttpClient['post']);

    await expect(
      transport.send('a'.repeat(64), { ...message, body: 'x'.repeat(5000) }),
    ).resolves.toEqual({
      status: 'permanent_failure',
      code: 'payload_too_large',
    });
    expect(post).not.toHaveBeenCalled();
  });
});
