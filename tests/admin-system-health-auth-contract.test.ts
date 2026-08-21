import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin system health auth contract', () => {
  it('authorizes before exposing deployment details', async () => {
    const source = await readUtf8(
      resolve(
        repositoryRoot,
        'admin-console',
        'app',
        'api',
        'system',
        'health',
        'route.ts',
      ),
    );
    const adminCheckIndex = source.indexOf("backendFetch('/v1/admin/session'");
    const unauthorizedIndex = source.indexOf('adminResponse.status === 401');
    const forbiddenIndex = source.indexOf('adminResponse.status === 403');
    const cookieDeleteIndex = source.indexOf(
      'cookieStore.delete(ADMIN_ACCESS_COOKIE)',
    );
    const healthProbeIndex = source.indexOf("backendFetch('/health')");
    const deploymentIndex = source.indexOf('...deploymentIdentity()');

    expect(adminCheckIndex).toBeGreaterThan(-1);
    expect(unauthorizedIndex).toBeGreaterThan(adminCheckIndex);
    expect(forbiddenIndex).toBeGreaterThan(unauthorizedIndex);
    expect(cookieDeleteIndex).toBeGreaterThan(forbiddenIndex);
    expect(healthProbeIndex).toBeGreaterThan(forbiddenIndex);
    expect(deploymentIndex).toBeGreaterThan(healthProbeIndex);
    expect(source).not.toContain("backendFetch('/v1/auth/refresh'");
    expect(source).toContain('cookieStore.delete(ADMIN_REFRESH_COOKIE)');
  });
});
