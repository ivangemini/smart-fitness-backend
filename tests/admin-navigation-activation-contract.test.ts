import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const adminShellPath = resolve(
  repositoryRoot,
  'admin-console',
  'components',
  'admin-shell.tsx',
);

describe('admin navigation activation contract', () => {
  it('exposes the verified Administration workspace in global navigation', async () => {
    const source = await readFile(adminShellPath, 'utf8');

    expect(source).toContain(
      "{ href: '/administration', label: 'Администрирование', icon: 'security' }",
    );
  });
});
