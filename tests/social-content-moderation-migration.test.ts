import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_moderation_migration_test';

runTests('social content moderation migration', () => {
  let testUrl: URL;
  let adminPool: Pool;
  let pool: Pool;

  beforeAll(async () => {
    if (!baseDatabaseUrl) {
      throw new Error('DATABASE_URL is required for migration tests');
    }
    testUrl = new URL(baseDatabaseUrl);
    testUrl.pathname = `/${databaseName}`;
    const adminUrl = new URL(baseDatabaseUrl);
    adminUrl.pathname = '/postgres';
    adminPool = new Pool({ connectionString: adminUrl.toString() });
    pool = new Pool({ connectionString: testUrl.toString() });

    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${databaseName};`);
    }
    await pool.query(
      'drop schema if exists drizzle cascade; drop schema if exists public cascade; create schema public;',
    );
    for (let attempt = 0; attempt < 2; attempt += 1) {
      execSync('npm run db:migrate', {
        cwd: process.cwd(),
        env: { ...process.env, DATABASE_URL: testUrl.toString() },
        stdio: 'inherit',
      });
    }
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await adminPool?.end();
  });

  it('creates the bounded table, indexes, Story caption surface, and account cascade', async () => {
    const columns = await pool.query<{
      column_name: string;
      is_nullable: string;
    }>(`
      select column_name, is_nullable
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'social_content_moderation_runs'
      order by ordinal_position;
    `);
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'id',
      'user_id',
      'surface',
      'submission_key',
      'content_hash',
      'schema_version',
      'policy_version',
      'provider_identifier',
      'model_identifier',
      'category_results',
      'decision',
      'reason_codes',
      'attempts',
      'latency_ms',
      'terminal_state',
      'failure_code',
      'created_at',
      'finished_at',
    ]);
    expect(
      columns.rows.find((row) => row.column_name === 'content_hash')
        ?.is_nullable,
    ).toBe('NO');

    const indexes = await pool.query<{ indexname: string }>(`
      select indexname from pg_indexes
      where schemaname = 'public'
        and tablename = 'social_content_moderation_runs';
    `);
    expect(indexes.rows.map((row) => row.indexname)).toEqual(
      expect.arrayContaining([
        'social_content_moderation_runs_submission_unique',
        'social_content_moderation_runs_user_created_idx',
        'social_content_moderation_runs_hash_idx',
      ]),
    );

    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Moderation Owner');`,
      [userId, `moderation-${randomUUID()}@example.com`],
    );
    await pool.query(
      `insert into social_content_moderation_runs
       (user_id, surface, submission_key, content_hash, schema_version,
        policy_version, provider_identifier, model_identifier,
        category_results, decision, reason_codes, attempts, latency_ms,
        terminal_state)
       values ($1, 'workout_caption', 'caption:test', $2, 1,
        'social-text-v1', 'fixture', 'fixture-model', '[]'::jsonb,
        'allow', '[]'::jsonb, 1, 4, 'completed');`,
      [userId, 'a'.repeat(64)],
    );
    await pool.query(
      `insert into social_content_moderation_runs
       (user_id, surface, submission_key, content_hash, schema_version,
        policy_version, provider_identifier, model_identifier,
        category_results, decision, reason_codes, attempts, latency_ms,
        terminal_state)
       values ($1, 'story_caption', 'story-caption:test', $2, 1,
        'social-text-v1', 'fixture', 'fixture-model', '[]'::jsonb,
        'allow', '[]'::jsonb, 1, 4, 'completed');`,
      [userId, 'c'.repeat(64)],
    );

    await expect(
      pool.query(
        `insert into social_content_moderation_runs
         (user_id, surface, submission_key, content_hash, schema_version,
          policy_version, category_results, decision, reason_codes, attempts,
          latency_ms, terminal_state)
         values ($1, 'workout_caption', 'caption:test', $2, 1,
          'social-text-v1', '[]'::jsonb, 'allow', '[]'::jsonb, 1, 4,
          'completed');`,
        [userId, 'b'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        `insert into social_content_moderation_runs
         (user_id, surface, submission_key, content_hash, schema_version,
          policy_version, category_results, decision, reason_codes, attempts,
          latency_ms, terminal_state)
         values ($1, 'workout_caption', 'caption:bad', 'raw-user-text', 1,
          'social-text-v1', '[]'::jsonb, 'allow', '[]'::jsonb, 1, 4,
          'completed');`,
        [userId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `insert into social_content_moderation_runs
         (user_id, surface, submission_key, content_hash, schema_version,
          policy_version, category_results, decision, reason_codes, attempts,
          latency_ms, terminal_state)
         values ($1, 'story_unknown', 'story:bad-surface', $2, 1,
          'social-text-v1', '[]'::jsonb, 'allow', '[]'::jsonb, 1, 4,
          'completed');`,
        [userId, 'd'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await pool.query('delete from users where id = $1;', [userId]);
    const remaining = await pool.query<{ count: string }>(
      'select count(*)::text as count from social_content_moderation_runs;',
    );
    expect(remaining.rows[0]?.count).toBe('0');
  });
});
