import { describe, expect, it } from 'vitest';

import { canControlPrivilegedAdminTarget } from '../src/services/admin/target-protection.js';

describe('admin privileged target protection', () => {
  it('allows owners to control another administrator account', () => {
    expect(canControlPrivilegedAdminTarget({ role: 'owner' }, true)).toBe(true);
  });

  it.each(['admin', 'moderator', 'support', 'editor'] as const)(
    'blocks %s from controlling an administrator account',
    (role) => {
      expect(canControlPrivilegedAdminTarget({ role }, true)).toBe(false);
    },
  );

  it.each(['owner', 'admin', 'moderator', 'support', 'editor'] as const)(
    'allows %s to control a non-admin target when the role permission permits it',
    (role) => {
      expect(canControlPrivilegedAdminTarget({ role }, false)).toBe(true);
    },
  );
});
