import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());
const administrationPagePath = resolve(
  repositoryRoot,
  'admin-console',
  'app',
  '(console)',
  'administration',
  'page.tsx',
);

describe('admin RBAC UI guardrails contract', () => {
  it('uses account search as the primary role-assignment path with UUID fallback', async () => {
    const source = await readFile(administrationPagePath, 'utf8');

    expect(source).toContain('const searchRoleTargets = async');
    expect(source).toContain('new URLSearchParams({');
    expect(source).toContain('`/api/admin/users?${params.toString()}`');
    expect(source).toContain('placeholder="Email или отображаемое имя"');
    expect(source).toContain('placeholder="UUID — резервный ручной путь"');
    expect(source).toContain('const selectRoleTarget =');
  });

  it('requires explicit confirmation before role and feature-flag mutations', async () => {
    const source = await readFile(administrationPagePath, 'utf8');

    const submitRoleStart = source.indexOf('const submitRole = async');
    const roleConfirmation = source.indexOf(
      'const confirmed = window.confirm(',
      submitRoleStart,
    );
    const roleMutation = source.indexOf(
      '`/api/admin/roles/${encodeURIComponent(userId)}`',
      submitRoleStart,
    );
    const toggleFlagStart = source.indexOf('const toggleFlag = async');
    const flagConfirmation = source.indexOf(
      'const confirmed = window.confirm(',
      toggleFlagStart,
    );
    const flagMutation = source.indexOf('await writeFlag(', toggleFlagStart);

    expect(submitRoleStart).toBeGreaterThanOrEqual(0);
    expect(roleConfirmation).toBeGreaterThan(submitRoleStart);
    expect(roleMutation).toBeGreaterThan(roleConfirmation);
    expect(toggleFlagStart).toBeGreaterThanOrEqual(0);
    expect(flagConfirmation).toBeGreaterThan(toggleFlagStart);
    expect(flagMutation).toBeGreaterThan(flagConfirmation);
    expect(source).toContain('Это изменит административные права доступа.');
    expect(source).toContain('Это может сразу изменить поведение приложения');
  });
});
