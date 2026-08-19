import { describe, expect, it } from 'vitest';

import { isConfiguredAdminEmail } from './admin.js';

describe('isConfiguredAdminEmail', () => {
  it('matches configured addresses case-insensitively', () => {
    expect(
      isConfiguredAdminEmail('Owner@Peptonio.com', [
        'owner@peptonio.com',
        'support@peptonio.com',
      ]),
    ).toBe(true);
  });

  it('trims configured and presented addresses', () => {
    expect(
      isConfiguredAdminEmail(' owner@peptonio.com ', [
        '  owner@peptonio.com  ',
      ]),
    ).toBe(true);
  });

  it('fails closed for an empty or unrelated allowlist', () => {
    expect(isConfiguredAdminEmail('owner@peptonio.com', [])).toBe(false);
    expect(
      isConfiguredAdminEmail('user@peptonio.com', ['owner@peptonio.com']),
    ).toBe(false);
  });
});
