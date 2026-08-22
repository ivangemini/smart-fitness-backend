import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());

const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin session v2 contract', () => {
  it('returns the resolved RBAC principal fields required by the Administration UI', async () => {
    const [routeSource, clientTypes, administrationPage] = await Promise.all([
      readUtf8(resolve(repositoryRoot, 'src', 'routes', 'admin', 'index.ts')),
      readUtf8(
        resolve(
          repositoryRoot,
          'admin-console',
          'lib',
          'control-plane-types.ts',
        ),
      ),
      readUtf8(
        resolve(
          repositoryRoot,
          'admin-console',
          'app',
          '(console)',
          'administration',
          'page.tsx',
        ),
      ),
    ]);

    expect(routeSource).toContain('getAdminPrincipal(request)');
    expect(routeSource).toContain('schemaVersion: 2 as const');
    expect(routeSource).toContain('role: admin.role');
    expect(routeSource).toContain('permissions: [...admin.permissions]');
    expect(routeSource).toContain('source: admin.source');

    expect(clientTypes).toContain('schemaVersion: 2;');
    expect(clientTypes).toContain('permissions: AdminPermission[];');
    expect(clientTypes).toContain("source: 'bootstrap' | 'persisted';");

    expect(administrationPage).toContain(
      "permissions.includes('admin.rbac.manage')",
    );
    expect(administrationPage).toContain(
      "permissions.includes('admin.feature_flags.write')",
    );
    expect(administrationPage).toContain(
      "permissions.includes('admin.audit.read')",
    );
  });
});
