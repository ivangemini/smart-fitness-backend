import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../src/db/migrations/0056_admin_control_plane.sql',
  import.meta.url,
);

describe('admin control-plane migration', () => {
  it('creates the RBAC, audit, suspension and feature flag authorities', async () => {
    const sql = await readFile(fileURLToPath(migrationUrl), 'utf8');

    expect(sql).toContain('CREATE TABLE "admin_role_assignments"');
    expect(sql).toContain('CREATE TABLE "admin_audit_events"');
    expect(sql).toContain('CREATE TABLE "admin_account_controls"');
    expect(sql).toContain('CREATE TABLE "admin_feature_flags"');
    expect(sql).toContain('admin_role_assignments_role_check');
    expect(sql).toContain('admin_audit_events_outcome_check');
  });
});