import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

import type { PushDeliveryMessage } from '../../modules/push-delivery/contracts.js';
import {
  FcmPushDeliveryTransport,
  GoogleServiceAccountTokenProvider,
  type PushFetch,
  type PushHttpResponse,
} from './fcm-transport.js';

const message: PushDeliveryMessage = {
  idempotencyKey: 'story:reaction:1',
  userId: 'user-1',
  title: 'Smart Fitness',
  body: 'You have new Story activity.',
  destination: '/social/story/story-1',
};

const response = (status: number, body: unknown): PushHttpResponse => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  json: async () => body,
  text: async () => JSON.stringify(body),
});

const accessTokenProvider = {
  getAccessToken: vi.fn(async () => 'oauth-access-token'),
};

describe('FcmPushDeliveryTransport', () => {
  it('sends notification and allowlisted destination data through HTTP v1', async () => {
    const fetchImpl = vi.fn<PushFetch>(async () =>
      response(200, { name: 'projects/project-1/messages/message-1' }),
    );
    const transport = new FcmPushDeliveryTransport({
      projectId: 'project-1',
      accessTokenProvider,
      fetchImpl,
    });

    await expect(transport.send('device-token-1', message)).resolves.toEqual({
      status: 'delivered',
      providerMessageId: 'projects/project-1/messages/message-1',
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://fcm.googleapis.com/v1/projects/project-1/messages:send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: 'Bearer oauth-access-token',
        }),
        body: JSON.stringify({
          message: {
            token: 'device-token-1',
            notification: {
              title: 'Smart Fitness',
              body: 'You have new Story activity.',
            },
            data: { destination: '/social/story/story-1' },
          },
        }),
      }),
    );
  });

  it('maps UNREGISTERED to invalid token', async () => {
    const transport = new FcmPushDeliveryTransport({
      projectId: 'project-1',
      accessTokenProvider,
      fetchImpl: async () =>
        response(404, {
          error: {
            status: 'NOT_FOUND',
            details: [{ errorCode: 'UNREGISTERED' }],
          },
        }),
    });

    await expect(transport.send('device-token-1', message)).resolves.toEqual({
      status: 'invalid_token',
      code: 'unregistered',
    });
  });

  it('maps quota and provider outages to retryable failures', async () => {
    const transport = new FcmPushDeliveryTransport({
      projectId: 'project-1',
      accessTokenProvider,
      fetchImpl: async () =>
        response(429, { error: { status: 'QUOTA_EXCEEDED' } }),
    });

    await expect(transport.send('device-token-1', message)).resolves.toEqual({
      status: 'retryable_failure',
      code: 'quota_exceeded',
    });
  });

  it('fails closed when an access token cannot be minted', async () => {
    const fetchImpl = vi.fn<PushFetch>();
    const transport = new FcmPushDeliveryTransport({
      projectId: 'project-1',
      accessTokenProvider: {
        getAccessToken: async () => {
          throw new Error('offline');
        },
      },
      fetchImpl,
    });

    await expect(transport.send('device-token-1', message)).resolves.toEqual({
      status: 'retryable_failure',
      code: 'fcm_auth_unavailable',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('GoogleServiceAccountTokenProvider', () => {
  it('mints and caches a scoped OAuth access token', async () => {
    const privateKey = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    const fetchImpl = vi.fn<PushFetch>(async () =>
      response(200, { access_token: 'cached-token', expires_in: 3600 }),
    );
    const provider = new GoogleServiceAccountTokenProvider({
      credentials: {
        clientEmail: 'push@example.iam.gserviceaccount.com',
        privateKey,
      },
      now: () => new Date('2026-08-15T20:00:00.000Z'),
      fetchImpl,
    });

    await expect(provider.getAccessToken()).resolves.toBe('cached-token');
    await expect(provider.getAccessToken()).resolves.toBe('cached-token');
    expect(fetchImpl).toHaveBeenCalledOnce();

    const [, init] = fetchImpl.mock.calls[0]!;
    expect(init.body).toContain(
      'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer',
    );
    const assertion = new URLSearchParams(init.body).get('assertion');
    expect(assertion).toMatch(/^[^.]+\.[^.]+\.[^.]+$/);
  });
});
