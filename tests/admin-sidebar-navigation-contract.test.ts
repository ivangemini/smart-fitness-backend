import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const readUtf8 = (path: string) => readFile(path, 'utf8');

describe('admin sidebar navigation contract', () => {
  it(
    'keeps desktop navigation scrollable while the footer stays reachable',
    async () => {
      const [layoutSource, shellSource, navigationSource] = await Promise.all([
        readUtf8(resolve(repositoryRoot, 'admin-console', 'app', 'layout.tsx')),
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

      const globalsIndex = layoutSource.indexOf("import './globals.css'");
      const navigationIndex = layoutSource.indexOf(
        "import './admin-navigation.css'",
      );

      expect(globalsIndex).toBeGreaterThan(-1);
      expect(navigationIndex).toBeGreaterThan(globalsIndex);
      expect(shellSource).toMatch(
        /className="sidebar-main"[\s\S]*?aria-label="Admin navigation"[\s\S]*?<\/nav>\s*<\/div>\s*<div className="sidebar-footer">/u,
      );
      expect(navigationSource).toContain('.sidebar-main {');
      expect(navigationSource).toContain('flex: 1 1 auto;');
      expect(navigationSource).toContain('overflow: hidden;');
      expect(navigationSource).toContain('.sidebar-main .nav {');
      expect(navigationSource).toContain('overflow-y: auto;');
      expect(navigationSource).toContain('.sidebar-footer {');
      expect(navigationSource).toContain('flex: 0 0 auto;');
    },
  );

  it(
    'preserves the existing single-row mobile navigation authority',
    async () => {
      const source = await readUtf8(
        resolve(
          repositoryRoot,
          'admin-console',
          'app',
          'admin-navigation.css',
        ),
      );

      expect(source).toContain('@media (max-width: 860px)');
      expect(source).toContain('.mobile-nav {');
      expect(source).toContain('overflow-x: auto;');
      expect(source).toContain('scroll-snap-type: x proximity;');
      expect(source).toContain('flex: 0 0 78px;');
    },
  );
});
