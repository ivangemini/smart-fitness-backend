import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { schema } from '../src/schema/index.js';

const repositoryRoot = resolve(process.cwd());
const routeRoot = join(repositoryRoot, 'src', 'routes');

const readUtf8 = (path: string) => readFile(path, 'utf8');

const collectTypeScriptFiles = async (directory: string): Promise<string[]> => {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return collectTypeScriptFiles(path);
      if (
        entry.isFile() &&
        entry.name.endsWith('.ts') &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.d.ts')
      ) {
        return [path];
      }
      return [];
    }),
  );
  return nested.flat();
};

const extractMarkedSection = (
  document: string,
  marker: 'route-inventory' | 'schema-inventory',
): string => {
  const start = `<!-- ${marker}:start -->`;
  const end = `<!-- ${marker}:end -->`;
  const startIndex = document.indexOf(start);
  const endIndex = document.indexOf(end);
  expect(startIndex, `${marker} start marker`).toBeGreaterThanOrEqual(0);
  expect(endIndex, `${marker} end marker`).toBeGreaterThan(startIndex);
  return document.slice(startIndex + start.length, endIndex);
};

const extractSourceRoutes = async (): Promise<string[]> => {
  const files = await collectTypeScriptFiles(routeRoot);
  const routes = new Set<string>();
  const routePattern =
    /\bapp\.(get|post|put|patch|delete|options|head)(?:<[\s\S]*?>)?\s*\(\s*(['"`])([^'"`]+)\2/g;

  for (const file of files) {
    const source = await readUtf8(file);
    for (const match of source.matchAll(routePattern)) {
      const method = match[1]?.toUpperCase();
      const path = match[3];
      if (method && path) routes.add(`${method} ${path}`);
    }
  }

  return [...routes].sort();
};

const extractDocumentedRoutes = (document: string): string[] => {
  const section = extractMarkedSection(document, 'route-inventory');
  const routes = [...section.matchAll(/^- `([A-Z]+ [^`]+)`\s*$/gm)].map(
    (match) => match[1],
  );
  expect(new Set(routes).size, 'duplicate documented routes').toBe(
    routes.length,
  );
  return routes.sort();
};

const extractDocumentedSchemaKeys = (document: string): string[] => {
  const section = extractMarkedSection(document, 'schema-inventory');
  const keys = [...section.matchAll(/^- `([A-Za-z_$][\w$]*)`\s*$/gm)].map(
    (match) => match[1],
  );
  expect(new Set(keys).size, 'duplicate documented schema keys').toBe(
    keys.length,
  );
  return keys.sort();
};

describe('documentation reference contracts', () => {
  it('keeps the API reference identical to literal Fastify route registrations', async () => {
    const sourceRoutes = await extractSourceRoutes();
    const apiReference = await readUtf8(
      join(repositoryRoot, 'docs', 'api-reference.md'),
    );

    expect(sourceRoutes.length).toBeGreaterThan(0);
    expect(extractDocumentedRoutes(apiReference)).toEqual(sourceRoutes);
  });

  it('keeps the data-model inventory identical to the exported Drizzle schema', async () => {
    const dataModel = await readUtf8(
      join(repositoryRoot, 'docs', 'data-model.md'),
    );
    const sourceKeys = Object.keys(schema).sort();

    expect(sourceKeys.length).toBeGreaterThan(0);
    expect(extractDocumentedSchemaKeys(dataModel)).toEqual(sourceKeys);
  });

  it('keeps status and handoff anchored to the canonical baseline', async () => {
    const status = await readUtf8(
      join(repositoryRoot, 'docs', 'current-status.md'),
    );
    const handoff = await readUtf8(
      join(repositoryRoot, 'docs', 'handoffs', 'latest.md'),
    );

    expect(status).toContain('project-context.md');
    expect(handoff).toContain('project-context.md');

    for (const document of [status, handoff]) {
      expect(document).not.toContain(
        '404963da88939ab2913a5f8a72ae90a51f77459f',
      );
      expect(document).not.toContain('feat/p14-push-delivery-outbox-worker');
    }
  });
});
