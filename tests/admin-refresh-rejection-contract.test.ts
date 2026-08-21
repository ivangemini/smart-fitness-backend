import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin refresh rejection contract', () => {
  it('clears rejected refreshed credentials', async () => {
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
  });
});
