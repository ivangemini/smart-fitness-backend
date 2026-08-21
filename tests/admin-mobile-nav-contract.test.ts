import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin mobile navigation contract', () => {
  it('keeps the fixed mobile navigation to one horizontal row', async () => {
    const source = await readUtf8(
      resolve(
        repositoryRoot,
        'admin-console',
        'components',
        'admin-shell.module.css',
      ),
    );

    expect(source).toContain('@media (max-width: 860px)');
    expect(source).toContain(':global(.mobile-nav.mobile-nav)');
    expect(source).toContain('display: flex;');
    expect(source).toContain('overflow-x: auto;');
    expect(source).toContain(':global(.mobile-nav .mobile-nav-link)');
    expect(source).toContain('flex: 0 0 76px;');
  });
});
