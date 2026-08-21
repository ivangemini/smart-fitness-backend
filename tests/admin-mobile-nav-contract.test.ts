import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin mobile navigation contract', () => {
  it('keeps the fixed mobile navigation to one horizontal row', async () => {
    const [shellSource, styleSource] = await Promise.all([
      readUtf8(
        resolve(repositoryRoot, 'admin-console', 'components', 'admin-shell.tsx'),
      ),
      readUtf8(
        resolve(
          repositoryRoot,
          'admin-console',
          'components',
          'admin-shell.module.css',
        ),
      ),
    ]);

    expect(shellSource).toContain('styles.mobileNav');
    expect(styleSource).toContain('@media (max-width: 860px)');
    expect(styleSource).toContain('.mobileNav.mobileNav');
    expect(styleSource).toContain('display: flex;');
    expect(styleSource).toContain('overflow-x: auto;');
    expect(styleSource).toContain('.mobileNav :global(.mobile-nav-link)');
    expect(styleSource).toContain('flex: 0 0 76px;');
  });
});
