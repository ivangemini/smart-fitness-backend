import { describe, expect, it } from 'vitest';

import { readAdminConfig } from './admin-env.js';

describe('readAdminConfig', () => {
  it('is disabled with an empty allowlist by default', () => {
    expect(readAdminConfig({})).toEqual({
      ADMIN_CONSOLE_ENABLED: false,
      ADMIN_USER_EMAILS: [],
    });
  });

  it('normalizes an explicit admin allowlist', () => {
    expect(
      readAdminConfig({
        ADMIN_CONSOLE_ENABLED: 'true',
        ADMIN_USER_EMAILS: ' Owner@Peptonio.com, support@peptonio.com ',
      }),
    ).toEqual({
      ADMIN_CONSOLE_ENABLED: true,
      ADMIN_USER_EMAILS: ['owner@peptonio.com', 'support@peptonio.com'],
    });
  });

  it('rejects malformed configured emails', () => {
    expect(() =>
      readAdminConfig({
        ADMIN_CONSOLE_ENABLED: 'true',
        ADMIN_USER_EMAILS: 'not-an-email',
      }),
    ).toThrow();
  });
});
