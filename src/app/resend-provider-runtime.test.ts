import { describe, expect, it } from 'vitest';

import type { AppConfig } from '../config/env.js';
import type {
  ProviderHttpRequest,
  ProviderHttpResponse,
  ProviderHttpTransport,
} from '../modules/provider-http/index.js';
import { createConfiguredResendPasswordResetDelivery } from './resend-provider-runtime.js';

const completeConfig = (): Partial<AppConfig> => ({
  NODE_ENV: 'production',
  PASSWORD_RESET_DELIVERY_PROVIDER: 'resend',
  PASSWORD_RESET_DELIVERY_API_KEY: 're_test_factory_key',
  PASSWORD_RESET_FROM_ADDRESS: 'security@example.com',
  PASSWORD_RESET_APP_LINK_BASE_URL:
    'https://app.example.com/auth/reset-password',
  PASSWORD_RESET_DELIVERY_TIMEOUT_MS: 2_000,
  PASSWORD_RESET_DELIVERY_MAX_ATTEMPTS: 2,
});

class SuccessTransport implements ProviderHttpTransport {
  readonly requests: ProviderHttpRequest[] = [];

  async request(input: ProviderHttpRequest): Promise<ProviderHttpResponse> {
    this.requests.push({
      ...input,
      ...(input.headers ? { headers: { ...input.headers } } : {}),
      ...(input.body ? { body: Buffer.from(input.body) } : {}),
    });
    return {
      status: 200,
      classification: 'success',
      contentType: 'application/json',
      body: Buffer.from('{"id":"factory-success"}', 'utf8'),
      rateLimit: { retryAfterMs: null, remaining: null, resetAt: null },
    };
  }
}

describe('Resend provider runtime composition', () => {
  it('preserves unavailable behavior when the provider is not selected', () => {
    expect(
      createConfiguredResendPasswordResetDelivery({
        NODE_ENV: 'production',
      }),
    ).toEqual({ configured: false });
  });

  it('fails closed for incomplete or unsafe selected configuration', () => {
    expect(
      createConfiguredResendPasswordResetDelivery({
        ...completeConfig(),
        PASSWORD_RESET_DELIVERY_API_KEY: undefined,
      }),
    ).toEqual({ configured: false });
    expect(
      createConfiguredResendPasswordResetDelivery({
        ...completeConfig(),
        PASSWORD_RESET_APP_LINK_BASE_URL: 'https://app.example.com/',
      }),
    ).toEqual({ configured: false });
  });

  it('composes the complete adapter through the shared bounded transport', async () => {
    const transport = new SuccessTransport();
    const runtime = createConfiguredResendPasswordResetDelivery(
      completeConfig(),
      {
        providerHttpTransport: transport,
      },
    );

    expect(runtime.configured).toBe(true);
    expect(runtime.delivery?.enabled).toBe(true);
    await expect(
      runtime.delivery?.send({
        email: 'user@example.com',
        token: 'A'.repeat(43),
        expiresAt: new Date('2026-08-03T10:00:00.000Z'),
      }),
    ).resolves.toBeUndefined();
    expect(transport.requests).toHaveLength(1);
    expect(transport.requests[0]).toMatchObject({
      method: 'POST',
      url: 'https://api.resend.com/emails',
      timeoutMs: 2_000,
      maxResponseBytes: 16 * 1024,
    });
    expect(transport.requests[0]?.headers).toMatchObject({
      authorization: 'Bearer re_test_factory_key',
      'content-type': 'application/json',
      'user-agent': 'smart-fitness-backend/password-reset',
    });
  });
});
