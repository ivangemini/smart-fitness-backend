import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { isConfiguredAdminEmail } from '../src/plugins/admin.js';
import {
  adminContentQuerySchema,
  adminUsersQuerySchema,
} from '../src/routes/admin/schemas.js';

const repositoryRoot = resolve(process.cwd());
const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin console contracts', () => {
  it('keeps every admin route behind the shared admin gate and read-only', async () => {
    const source = await readUtf8(
      resolve(repositoryRoot, 'src', 'routes', 'admin', 'index.ts'),
    );
    const adminRouteLiterals =
      source.match(/['"`]\/v1\/admin\/[^'"`]+['"`]/g) ?? [];
    const guardedRoutes =
      source.match(/\{\s*preHandler:\s*requireAdmin\s*\}/g) ?? [];

    expect(adminRouteLiterals.length).toBeGreaterThan(0);
    expect(guardedRoutes).toHaveLength(adminRouteLiterals.length);
    expect(source).not.toMatch(
      /app\.(?:post|put|patch|delete)\s*\(\s*['"`]\/v1\/admin\//,
    );
  });

  it('keeps the admin gate fail-closed on feature flag and allowlist', async () => {
    const source = await readUtf8(
      resolve(repositoryRoot, 'src', 'plugins', 'admin.ts'),
    );

    expect(source).toContain('config.ADMIN_CONSOLE_ENABLED !== true');
    expect(source).toContain('config.ADMIN_USER_EMAILS ?? []');
  });

  it('normalizes exact admin allowlist email matches', () => {
    expect(
      isConfiguredAdminEmail(' Admin@Peptonio.com ', [
        'admin@peptonio.com',
        'ops@peptonio.com',
      ]),
    ).toBe(true);
    expect(
      isConfiguredAdminEmail('not-admin@peptonio.com', ['admin@peptonio.com']),
    ).toBe(false);
  });

  it('keeps user directory defaults and activity values explicit', () => {
    expect(adminUsersQuerySchema.parse({})).toEqual({
      limit: 25,
      offset: 0,
      sort: 'newest',
      activity: 'all',
    });

    for (const activity of [
      'all',
      'active_session',
      'has_workouts',
      'no_workouts',
      'has_coach',
      'has_labs',
      'has_social',
      'has_learning',
    ] as const) {
      expect(adminUsersQuerySchema.parse({ activity }).activity).toBe(activity);
    }
  });

  it('rejects unknown or out-of-bounds user directory query values', () => {
    expect(
      adminUsersQuerySchema.safeParse({ activity: 'recent' }).success,
    ).toBe(false);
    expect(adminUsersQuerySchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(adminUsersQuerySchema.safeParse({ offset: -1 }).success).toBe(false);
    expect(
      adminUsersQuerySchema.safeParse({ unexpected: 'value' }).success,
    ).toBe(false);
  });

  it('keeps product activity filters server-side before pagination', async () => {
    const source = await readUtf8(
      resolve(repositoryRoot, 'src', 'repositories', 'admin-user-directory.ts'),
    );

    for (const filter of [
      "case 'has_coach':",
      "case 'has_labs':",
      "case 'has_social':",
      "case 'has_learning':",
    ]) {
      expect(source).toContain(filter);
    }
    expect(source).toContain('from ${coachRuns}');
    expect(source).toContain('from ${labDocuments}');
    expect(source).toContain('from ${socialWorkoutPosts}');
    expect(source).toContain('from ${knowledgeLearningStates}');

    const whereIndex = source.indexOf('.where(userCondition)');
    const limitIndex = source.indexOf('.limit(input.limit)');
    expect(whereIndex).toBeGreaterThan(-1);
    expect(limitIndex).toBeGreaterThan(whereIndex);
  });

  it('keeps catalog browser defaults bounded and explicit', () => {
    expect(adminContentQuerySchema.parse({})).toEqual({
      catalogKind: 'exercise',
      catalogLimit: 25,
      catalogOffset: 0,
      catalogSort: 'name_asc',
    });

    expect(
      adminContentQuerySchema.parse({
        catalogKind: 'food',
        catalogLimit: '50',
        catalogOffset: '25',
        catalogQuery: ' whey ',
        catalogSort: 'updated_desc',
      }),
    ).toEqual({
      catalogKind: 'food',
      catalogLimit: 50,
      catalogOffset: 25,
      catalogQuery: 'whey',
      catalogSort: 'updated_desc',
    });
  });

  it('rejects malformed or unbounded catalog browser queries', () => {
    expect(
      adminContentQuerySchema.safeParse({ catalogKind: 'cache' }).success,
    ).toBe(false);
    expect(
      adminContentQuerySchema.safeParse({ catalogLimit: 101 }).success,
    ).toBe(false);
    expect(
      adminContentQuerySchema.safeParse({ catalogOffset: -1 }).success,
    ).toBe(false);
    expect(
      adminContentQuerySchema.safeParse({ catalogQuery: '   ' }).success,
    ).toBe(false);
    expect(
      adminContentQuerySchema.safeParse({ unexpected: 'value' }).success,
    ).toBe(false);
  });

  it('refreshes the BFF session when the short-lived access cookie is absent', async () => {
    const source = await readUtf8(
      resolve(
        repositoryRoot,
        'admin-console',
        'app',
        'api',
        'admin',
        '[...path]',
        'route.ts',
      ),
    );

    expect(source).not.toContain('if (!accessToken || !refreshToken)');
    expect(source).toContain('if (!accessToken || response?.status === 401)');
    expect(source).toContain(
      'const refreshAttempt = await refreshAdminSession',
    );
  });

  it(
    'clears refreshed BFF credentials when admin reauthentication is still rejected',
    async () => {
      const source = await readUtf8(
        resolve(
          repositoryRoot,
          'admin-console',
          'app',
          'api',
          'admin',
          '[...path]',
          'route.ts',
        ),
      );
      const rejectedResponseIndex = source.indexOf(
        'if (response.status === 401 || response.status === 403)',
      );

      expect(rejectedResponseIndex).toBeGreaterThan(-1);
      const rejectionBlock = source.slice(rejectedResponseIndex);
      expect(rejectionBlock).toContain(
        'cookieStore.delete(ADMIN_ACCESS_COOKIE)',
      );
      expect(rejectionBlock).toContain(
        'cookieStore.delete(ADMIN_REFRESH_COOKIE)',
      );
    },
  );

  it('keeps refresh-only sessions routable until the BFF validates them', async () => {
    const [layoutSource, homeSource] = await Promise.all([
      readUtf8(
        resolve(
          repositoryRoot,
          'admin-console',
          'app',
          '(console)',
          'layout.tsx',
        ),
      ),
      readUtf8(resolve(repositoryRoot, 'admin-console', 'app', 'page.tsx')),
    ]);

    expect(layoutSource).toMatch(
      /!cookieStore\.has\(ADMIN_ACCESS_COOKIE\)\s*&&\s*!cookieStore\.has\(ADMIN_REFRESH_COOKIE\)/u,
    );
    expect(homeSource).toMatch(
      /cookieStore\.has\(ADMIN_ACCESS_COOKIE\)\s*\|\|\s*cookieStore\.has\(ADMIN_REFRESH_COOKIE\)/u,
    );
  });

  it('keeps sign-out fail-closed', async () => {
    const shellSource = await readUtf8(
      resolve(repositoryRoot, 'admin-console', 'components', 'admin-shell.tsx'),
    );
    const failureIndex = shellSource.indexOf('if (!response?.ok)');
    const redirectIndex = shellSource.indexOf("router.replace('/login')");

    expect(shellSource).toContain("fetch('/api/auth/logout'");
    expect(shellSource).toContain('setLogoutError(true)');
    expect(failureIndex).toBeGreaterThan(-1);
    expect(redirectIndex).toBeGreaterThan(failureIndex);
  });

  it('keeps BFF logout cookie cleanup authoritative', async () => {
    const source = await readUtf8(
      resolve(
        repositoryRoot,
        'admin-console',
        'app',
        'api',
        'auth',
        'logout',
        'route.ts',
      ),
    );

    expect(source).toContain('cookieStore.delete(ADMIN_ACCESS_COOKIE)');
    expect(source).toContain('cookieStore.delete(ADMIN_REFRESH_COOKIE)');
  });

  it('keeps mobile sign-out reachable', async () => {
    const shellSource = await readUtf8(
      resolve(repositoryRoot, 'admin-console', 'components', 'admin-shell.tsx'),
    );
    const globalStyleSource = await readUtf8(
      resolve(repositoryRoot, 'admin-console', 'app', 'globals.css'),
    );

    expect(globalStyleSource).toContain('@media (max-width: 860px)');
    expect(globalStyleSource).toContain('.sidebar {');
    expect(globalStyleSource).toContain('display: none;');
    expect(shellSource).toContain('styles.mobileLogoutButton');
    expect(shellSource).toContain("'Retry sign out'");
    expect(shellSource).toContain('onClick={logout}');
  });

  it('keeps the mobile sign-out target touch-friendly', async () => {
    const source = await readUtf8(
      resolve(
        repositoryRoot,
        'admin-console',
        'components',
        'admin-shell.module.css',
      ),
    );

    expect(source).toContain('.mobileLogoutButton');
    expect(source).toContain('width: 44px');
    expect(source).toContain('height: 44px');
    expect(source).toContain('.mobileLogoutError');
    expect(source).toContain('display: block;');
  });
});
