import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const administrationRoot = resolve(
  repositoryRoot,
  'admin-console',
  'app',
  '(console)',
  'administration',
);

const protectedMultiReadPages = [
  'page.tsx',
  'delivery-sync/page.tsx',
  'privacy/page.tsx',
  'knowledge/page.tsx',
] as const;

describe('admin write-plane refresh serialization contract', () => {
  it.each(protectedMultiReadPages)(
    'serializes protected BFF reads in %s',
    async (relativePath) => {
      const source = await readFile(
        resolve(administrationRoot, relativePath),
        'utf8',
      );

      expect(source).not.toContain('Promise.all(');
    },
  );
});
