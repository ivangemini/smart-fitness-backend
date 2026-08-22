import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { adminWriteAuditQuerySchema } from '../src/routes/admin/write-schemas.js';

const repositoryRoot = resolve(process.cwd());

const readRepositoryFile = (path: string) =>
  readFile(resolve(repositoryRoot, path), 'utf8');

describe('admin audit viewer contract', () => {
  it('accepts bounded server-side audit filters and rejects unknown keys', () => {
    expect(
      adminWriteAuditQuerySchema.parse({
        limit: '25',
        offset: '50',
        actorRole: 'support',
        outcome: 'failed',
        action: 'session.revoke_all',
        targetType: 'user',
        targetId: 'target-123',
        requestId: 'request-456',
      }),
    ).toEqual({
      limit: 25,
      offset: 50,
      actorRole: 'support',
      outcome: 'failed',
      action: 'session.revoke_all',
      targetType: 'user',
      targetId: 'target-123',
      requestId: 'request-456',
    });

    expect(() =>
      adminWriteAuditQuerySchema.parse({ actorRole: 'superadmin' }),
    ).toThrow();
    expect(() =>
      adminWriteAuditQuerySchema.parse({ limit: 25, unknown: 'nope' }),
    ).toThrow();
  });

  it('wires every supported filter into the database query', async () => {
    const source = await readRepositoryFile(
      'src/services/admin/access-control.ts',
    );

    expect(source).toContain('eq(adminAuditEvents.actorRole, input.actorRole)');
    expect(source).toContain('eq(adminAuditEvents.outcome, input.outcome)');
    expect(source).toContain('eq(adminAuditEvents.action, input.action)');
    expect(source).toContain(
      'eq(adminAuditEvents.targetType, input.targetType)',
    );
    expect(source).toContain('eq(adminAuditEvents.targetId, input.targetId)');
    expect(source).toContain('eq(adminAuditEvents.requestId, input.requestId)');
  });

  it('exposes a dedicated audit page with filters and offset pagination', async () => {
    const [layout, page] = await Promise.all([
      readRepositoryFile(
        'admin-console/app/(console)/administration/layout.tsx',
      ),
      readRepositoryFile(
        'admin-console/app/(console)/administration/audit/page.tsx',
      ),
    ]);

    expect(layout).toContain("href: '/administration/audit'");
    expect(page).toContain('const pageSize = 25');
    expect(page).toContain('/api/admin/audit?${params.toString()}');
    expect(page).toContain("appendFilter(params, 'actorRole'");
    expect(page).toContain("appendFilter(params, 'outcome'");
    expect(page).toContain("appendFilter(params, 'action'");
    expect(page).toContain("appendFilter(params, 'targetType'");
    expect(page).toContain("appendFilter(params, 'targetId'");
    expect(page).toContain("appendFilter(params, 'requestId'");
    expect(page).toContain('offset + pageSize');
    expect(page).toContain('Math.max(0, offset - pageSize)');
  });
});
