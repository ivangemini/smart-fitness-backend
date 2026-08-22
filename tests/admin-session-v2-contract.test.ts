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

  it('accepts the same RBAC-aware session v2 contract before persisting browser auth cookies', async () => {
    const loginRoute = await readUtf8(
      resolve(
        repositoryRoot,
        'admin-console',
        'app',
        'api',
        'auth',
        'login',
        'route.ts',
      ),
    );

    expect(loginRoute).toContain('schemaVersion: z.literal(2)');
    expect(loginRoute).toContain(
      "role: z.enum(['owner', 'admin', 'moderator', 'support', 'editor'])",
    );
    expect(loginRoute).toContain('permissions: z.array(');
    expect(loginRoute).toContain("source: z.enum(['bootstrap', 'persisted'])");
    expect(loginRoute).not.toContain('schemaVersion: z.literal(1)');
    expect(loginRoute).not.toContain("role: z.literal('admin')");

    const validationIndex = loginRoute.indexOf(
      'const adminSession = adminSessionResponseSchema.safeParse(',
    );
    const accessCookieIndex = loginRoute.indexOf(
      'cookieStore.set(\n    ADMIN_ACCESS_COOKIE,',
    );
    const refreshCookieIndex = loginRoute.indexOf(
      'cookieStore.set(\n    ADMIN_REFRESH_COOKIE,',
    );

    expect(validationIndex).toBeGreaterThanOrEqual(0);
    expect(accessCookieIndex).toBeGreaterThan(validationIndex);
    expect(refreshCookieIndex).toBeGreaterThan(accessCookieIndex);
  });
});
