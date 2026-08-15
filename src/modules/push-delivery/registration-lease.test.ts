import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PUSH_REGISTRATION_LEASE_MS,
  isPushRegistrationLeaseActive,
} from './registration-lease.js';

const now = new Date('2026-08-15T20:00:00.000Z');

describe('push registration lease', () => {
  it('keeps registrations eligible through the exact lease boundary', () => {
    expect(
      isPushRegistrationLeaseActive(
        new Date(now.getTime() - DEFAULT_PUSH_REGISTRATION_LEASE_MS),
        now,
      ),
    ).toBe(true);
  });

  it('makes a registration ineligible after the lease expires', () => {
    expect(
      isPushRegistrationLeaseActive(
        new Date(now.getTime() - DEFAULT_PUSH_REGISTRATION_LEASE_MS - 1),
        now,
      ),
    ).toBe(false);
  });

  it('rejects an invalid lease configuration', () => {
    expect(() => isPushRegistrationLeaseActive(now, now, 0)).toThrow(
      'invalid_push_registration_lease',
    );
  });
});
