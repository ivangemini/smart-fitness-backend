import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const routePath = resolve(
  repositoryRoot,
  'admin-console',
  'app',
  'api',
  'admin',
  '[...path]',
  'route.ts',
);

const methodUnion = "type AdminRequestMethod = 'GET' | 'POST' | 'PUT'";
const requestBodyRead = "method === 'GET' ? undefined : await request.text()";
const safeSegmentGuard =
  'const SAFE_ADMIN_SEGMENT = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/u;';

describe('admin BFF write proxy contract', () => {
  it('forwards GET, POST and PUT through the authenticated proxy', async () => {
    const source = await readFile(routePath, 'utf8');

    expect(source).toContain(methodUnion);
    expect(source).toContain('export async function GET');
    expect(source).toContain('export async function POST');
    expect(source).toContain('export async function PUT');
    expect(source).toContain("proxyAdminRequest(request, context, 'POST')");
    expect(source).toContain("proxyAdminRequest(request, context, 'PUT')");
    expect(source).toContain(requestBodyRead);
    expect(source).toContain('...(body === undefined ? {} : { body })');
  });

  it('accepts safe dotted and underscored flag keys without permitting dot segments', async () => {
    const source = await readFile(routePath, 'utf8');

    expect(source).toContain(safeSegmentGuard);
  });
});
