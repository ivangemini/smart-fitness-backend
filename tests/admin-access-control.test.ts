import { describe, expect, it } from 'vitest';

import {
  hasAdminPermission,
  isBootstrapAdminEmail,
  permissionsForRole,
  type AdminPrincipal,
} from '../src/services/admin/access-control.js';

const principal = (role: AdminPrincipal['role']): AdminPrincipal => ({
  userId: '00000000-0000-4000-8000-000000000001',
  email: 'operator@example.com',
  role,
  permissions: permissionsForRole(role),
  source: 'persisted',
});

describe('admin access control', () => {
  it('treats the bootstrap allowlist as case-insensitive owner recovery access', () => {
    expect(
      isBootstrapAdminEmail('Owner@Example.COM', [' owner@example.com ']),
    ).toBe(true);
  });

  it('keeps RBAC management owner-only', () => {
    expect(hasAdminPermission(principal('owner'), 'admin.rbac.manage')).toBe(
      true,
    );
    expect(hasAdminPermission(principal('admin'), 'admin.rbac.manage')).toBe(
      false,
    );
  });

  it('scopes moderation and editorial roles to their domains', () => {
    expect(
      hasAdminPermission(principal('moderator'), 'admin.moderation.write'),
    ).toBe(true);
    expect(
      hasAdminPermission(principal('moderator'), 'admin.knowledge.write'),
    ).toBe(false);
    expect(hasAdminPermission(principal('editor'), 'admin.knowledge.write')).toBe(
      true,
    );
    expect(hasAdminPermission(principal('editor'), 'admin.users.suspend')).toBe(
      false,
    );
  });

  it('allows support to suspend accounts and revoke sessions without RBAC access', () => {
    const support = principal('support');
    expect(hasAdminPermission(support, 'admin.users.suspend')).toBe(true);
    expect(hasAdminPermission(support, 'admin.sessions.revoke')).toBe(true);
    expect(hasAdminPermission(support, 'admin.rbac.manage')).toBe(false);
  });
});