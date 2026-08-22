import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin refresh rejection contract', () => {
  it('clears rejected authority while preserving permission denials', async () => {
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

    expect(source).toContain('const shouldClearAdminSession');
    expect(source).toContain("parsed.data.error.code === 'ADMIN_FORBIDDEN'");
    expect(source).toContain(
      "parsed.data.error.code === 'AUTH_ACCOUNT_SUSPENDED'",
    );
    expect(source).not.toContain(
      "parsed.data.error.code === 'ADMIN_PERMISSION_DENIED'",
    );

    const clearIndex = source.indexOf(
      'if (await shouldClearAdminSession(response))',
    );
    expect(clearIndex).toBeGreaterThan(-1);
    const rejectionBlock = source.slice(clearIndex);
    expect(rejectionBlock).toContain('cookieStore.delete(ADMIN_ACCESS_COOKIE)');
    expect(rejectionBlock).toContain(
      'cookieStore.delete(ADMIN_REFRESH_COOKIE)',
    );
  });
});
