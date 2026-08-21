import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin desktop sidebar overflow contract', () => {
  it('scrolls navigation content without displacing the footer', async () => {
    const [shellSource, navigationStyleSource] = await Promise.all([
      readUtf8(
        resolve(
          repositoryRoot,
          'admin-console',
          'components',
          'admin-shell.tsx',
        ),
      ),
      readUtf8(
        resolve(
          repositoryRoot,
          'admin-console',
          'app',
          'admin-navigation.css',
        ),
      ),
    ]);

    expect(shellSource).toMatch(
      /className="sidebar-main"[\s\S]*?aria-label="Admin navigation"[\s\S]*?<\/nav>\s*<\/div>\s*<div className="sidebar-footer">/u,
    );
    expect(navigationStyleSource).toMatch(
      /\.sidebar-main\s*{[\s\S]*?flex:\s*1 1 auto;[\s\S]*?overflow-y:\s*auto;/u,
    );
    expect(navigationStyleSource).toContain(
      'overscroll-behavior-y: contain;',
    );
    expect(navigationStyleSource).toMatch(
      /\.sidebar-footer\s*{[\s\S]*?flex:\s*0 0 auto;/u,
    );
  });
});
