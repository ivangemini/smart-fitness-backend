import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName =
  `smart_fitness_review_evidence_migration_${randomUUID().replaceAll('-', '')}`;
const testUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testUrl) testUrl.pathname = `/${databaseName}`;
if (adminUrl) adminUrl.pathname = '/postgres';

runTests('Social media review evidence export migration', () => {
  const adminPool = adminUrl
    ? new Pool({ connectionString: adminUrl.toString() })
    : null;
  const pool = testUrl
    ? new Pool({ connectionString: testUrl.toString() })
    : null;

  beforeAll(async () => {
    if (!adminPool || !pool || !testUrl) return;
    await adminPool.query(`create database ${databaseName};`);
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: testUrl.toString() },
      stdio: 'inherit',
    });
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool?.query(
      `select pg_terminate_backend(pid) from pg_stat_activity
       where datname = $1 and pid <> pg_backend_pid();`,
      [databaseName],
    );
    await adminPool?.query(`drop database if exists ${databaseName};`);
    await adminPool?.end();
  });

  it('creates the privacy-safe export audit table, index, and guard', async () => {
    const columns = await pool!.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public'
       and table_name = 'social_media_review_evidence_exports'
       order by ordinal_position;`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'id',
      'asset_id',
      'operator_id',
      'state_version',
      'sha256',
      'content_length',
      'created_at',
    ]);

    const indexes = await pool!.query<{ indexname: string }>(
      `select indexname from pg_indexes where schemaname = 'public'
       and indexname = 'social_media_review_evidence_exports_asset_created_idx';`,
    );
    expect(indexes.rows).toEqual([
      {
        indexname:
          'social_media_review_evidence_exports_asset_created_idx',
      },
    ]);

    const triggers = await pool!.query<{ tgname: string }>(
      `select tgname from pg_trigger where not tgisinternal
       and tgname = 'social_media_review_evidence_exports_guard';`,
    );
    expect(triggers.rows).toEqual([
      { tgname: 'social_media_review_evidence_exports_guard' },
    ]);
  });
});
