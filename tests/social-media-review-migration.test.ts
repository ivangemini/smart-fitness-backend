import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_media_review_migration_${randomUUID().replaceAll('-', '')}`;
const testUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testUrl) testUrl.pathname = `/${databaseName}`;
if (adminUrl) adminUrl.pathname = '/postgres';

runTests('Social media review migration', () => {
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
  }, 30_000);

  it('creates manual-review metadata, queue index, and append-only audit', async () => {
    const columns = await pool!.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'social_media_assets'
       and column_name in ('manual_review_decision', 'manual_reviewed_at')
       order by column_name;`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'manual_review_decision',
      'manual_reviewed_at',
    ]);

    const tables = await pool!.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public'
       and table_name = 'social_media_review_actions';`,
    );
    expect(tables.rows).toEqual([
      { table_name: 'social_media_review_actions' },
    ]);

    const indexes = await pool!.query<{ indexname: string }>(
      `select indexname from pg_indexes
       where schemaname = 'public'
       and indexname in (
         'social_media_assets_manual_review_queue_idx',
         'social_media_review_actions_asset_created_idx',
         'social_media_review_actions_operator_created_idx'
       ) order by indexname;`,
    );
    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      'social_media_assets_manual_review_queue_idx',
      'social_media_review_actions_asset_created_idx',
      'social_media_review_actions_operator_created_idx',
    ]);

    const trigger = await pool!.query<{ tgname: string }>(
      `select tgname from pg_trigger
       where not tgisinternal
       and tgname = 'social_media_review_actions_append_only';`,
    );
    expect(trigger.rows).toEqual([
      { tgname: 'social_media_review_actions_append_only' },
    ]);
  });
});
