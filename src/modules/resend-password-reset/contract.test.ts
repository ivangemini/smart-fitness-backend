import { describe, expect, it } from 'vitest';

import {
  RESEND_PASSWORD_RESET_ENDPOINT,
  RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES,
  RESEND_PASSWORD_RESET_USER_AGENT,
  ResendPasswordResetContractError,
  buildResendPasswordResetRequest,
  parseResendPasswordResetResponse,
  type ResendPasswordResetContractInput,
} from './contract.js';

const input = (): ResendPasswordResetContractInput => ({
  email: 'user@example.com',
  token: 'A'.repeat(43),
  expiresAt: new Date('2026-08-03T08:00:00.000Z'),
  apiKey: 're_test_contract_key',
  fromAddress: 'security@example.com',
  appLinkBaseUrl: 'https://app.example.com/auth/reset-password',
});

const expectConstantContractError = (
  operation: () => unknown,
  secret?: string,
): void => {
  try {
    operation();
    throw new Error('Expected Resend contract error');
  } catch (error) {
    expect(error).toBeInstanceOf(ResendPasswordResetContractError);
    expect(String(error)).toBe(
      'ResendPasswordResetContractError: Resend password reset contract failed',
    );
    if (secret) {
      expect(String(error)).not.toContain(secret);
      expect(JSON.stringify(error)).not.toContain(secret);
    }
  }
};

describe('Resend password reset request contract', () => {
  it('builds the fixed HTTPS endpoint, required headers, and bilingual payload', () => {
    const request = buildResendPasswordResetRequest(input());
    const body = JSON.parse(request.body.toString('utf8')) as Record<
      string,
      unknown
    >;

    expect(request.method).toBe('POST');
    expect(request.url).toBe(RESEND_PASSWORD_RESET_ENDPOINT);
    expect(request.maxResponseBytes).toBe(
      RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES,
    );
    expect(request.headers).toEqual({
      authorization: 'Bearer re_test_contract_key',
      'content-type': 'application/json',
      'idempotency-key':
        'password-reset-a1c0dc8e677c1804cf7cb1dc8354af689e7b398c55adb9b9e91e8043eac7d9d8',
      'user-agent': RESEND_PASSWORD_RESET_USER_AGENT,
    });
    expect(body.from).toBe('security@example.com');
    expect(body.to).toEqual(['user@example.com']);
    expect(body.subject).toContain('Reset your Smart Fitness password');
    expect(body.subject).toContain('Сброс пароля Smart Fitness');
    expect(body.text).toContain('A password reset was requested');
    expect(body.text).toContain('Для вашей учётной записи');
    expect(body.text).toContain(
      `https://app.example.com/auth/reset-password?token=${'A'.repeat(43)}`,
    );
    expect(body.html).toContain('lang="en"');
    expect(body.html).toContain('lang="ru"');
    expect(body.html).toContain('2026-08-03T08:00:00.000Z');
    expect(request.body.toString('utf8')).not.toContain('re_test_contract_key');
  });

  it('derives stable non-token idempotency keys', () => {
    const first = buildResendPasswordResetRequest(input());
    const second = buildResendPasswordResetRequest(input());
    const changed = buildResendPasswordResetRequest({
      ...input(),
      token: 'B'.repeat(43),
    });

    expect(first.headers['idempotency-key']).toBe(
      second.headers['idempotency-key'],
    );
    expect(changed.headers['idempotency-key']).not.toBe(
      first.headers['idempotency-key'],
    );
    expect(first.headers['idempotency-key']).not.toContain('A'.repeat(20));
  });

  it('rejects unsafe credentials, recipients, tokens, and link bases', () => {
    const unsafe = [
      { apiKey: 're_bad\nkey' },
      { email: 'not-an-email' },
      { fromAddress: 'Smart Fitness <security@example.com>' },
      { token: 'short' },
      { token: `${'A'.repeat(42)}?` },
      { appLinkBaseUrl: 'http://app.example.com/auth/reset-password' },
      {
        appLinkBaseUrl: 'https://user:pass@app.example.com/auth/reset-password',
      },
      {
        appLinkBaseUrl: 'https://app.example.com/auth/reset-password?token=old',
      },
      {
        appLinkBaseUrl: 'https://app.example.com/auth/reset-password#fragment',
      },
      { appLinkBaseUrl: 'https://app.example.com/' },
      { expiresAt: new Date(Number.NaN) },
    ];

    for (const override of unsafe) {
      const secret = 'apiKey' in override ? String(override.apiKey) : undefined;
      expectConstantContractError(
        () =>
          buildResendPasswordResetRequest({
            ...input(),
            ...override,
          } as ResendPasswordResetContractInput),
        secret,
      );
    }
  });

  it('HTML-escapes the configured link while preserving its URL semantics', () => {
    const request = buildResendPasswordResetRequest({
      ...input(),
      appLinkBaseUrl: 'https://app.example.com/auth/reset-password/path&part',
    });
    const body = JSON.parse(request.body.toString('utf8')) as {
      html: string;
      text: string;
    };

    expect(body.text).toContain('/path&part?token=');
    expect(body.html).toContain('/path&amp;part?token=');
    expect(body.html).not.toContain('/path&part?token=');
  });
});

describe('Resend password reset response contract', () => {
  it('parses the exact bounded success response', () => {
    expect(
      parseResendPasswordResetResponse(
        Buffer.from('{"id":"49a3999c-0ce1-4ea6-ab68-afcd6dc2e794"}'),
      ),
    ).toEqual({ id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
  });

  it('rejects malformed, unknown-field, invalid-id, empty, and oversized responses', () => {
    for (const body of [
      Buffer.alloc(0),
      Buffer.from('{'),
      Buffer.from('{"id":"ok","extra":true}'),
      Buffer.from('{"id":"contains spaces"}'),
      Buffer.alloc(RESEND_PASSWORD_RESET_MAX_RESPONSE_BYTES + 1, 0x61),
    ]) {
      expectConstantContractError(() => parseResendPasswordResetResponse(body));
    }
  });
});
