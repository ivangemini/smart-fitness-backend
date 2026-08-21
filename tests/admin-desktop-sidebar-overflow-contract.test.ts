import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin desktop sidebar overflow contract', () => {
  it('scrolls navigation content without displacing the footer', async () => {
    const [shellSource, styleSource] = await Promise.all([
      readUtf8(
        resolve(
          repositoryRoot,
          'admin-console',
          'components',
          'admin-shell.tsx',
        ),
      ),
      readUtf8(resolve(repositoryRoot, 'admin-console', 'app', 'globals.css')),
    ]);

    expect(shellSource).toMatch(
      /className="sidebar-main"[\s\S]*?aria-label="Admin navigation"[\s\S]*?<\/nav>\s*<\/div>\s*<div className="sidebar-footer">/u,
    );
    expect(styleSource).toMatch(
      /\.sidebar-main\s*{[\s\S]*?flex:\s*1 1 auto;[\s\S]*?overflow-y:\s*auto;/u,
    );
    expect(styleSource).toContain('overscroll-behavior-y: contain;');
    expect(styleSource).toMatch(
      /\.sidebar-footer\s*{[\s\S]*?flex:\s*0 0 auto;/u,
    );
  });
});
