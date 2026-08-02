import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_workout_post_media_migration_test';

runTests('social workout post media migration', () => {
  let adminPool: Pool;
  let pool: Pool;
  let testUrl: URL;

  beforeAll(async () => {
    if (!baseDatabaseUrl) throw new Error('DATABASE_URL is required');
    testUrl = new URL(baseDatabaseUrl);
    testUrl.pathname = `/${databaseName}`;
    const adminUrl = new URL(baseDatabaseUrl);
    adminUrl.pathname = '/postgres';
    adminPool = new Pool({ connectionString: adminUrl.toString() });
    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${databaseName};`);
    }
    pool = new Pool({ connectionString: testUrl.toString() });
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

  it('adds one nullable media reference and no image bytes', async () => {
    const columns = await pool.query<{ column_name: string }>(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'social_workout_posts';
    `);
    const names = columns.rows.map((row) => row.column_name);
    expect(names).toContain('media_asset_id');
    expect(names).not.toEqual(
      expect.arrayContaining(['image_bytes', 'media_bytes', 'asset_bytes']),
    );

    const constraints = await pool.query<{ conname: string }>(`
      select conname from pg_constraint
      where conrelid = 'social_workout_posts'::regclass;
    `);
    expect(constraints.rows.map((row) => row.conname)).toContain(
      'social_workout_posts_media_asset_fk',
    );

    const indexes = await pool.query<{ indexname: string }>(`
      select indexname from pg_indexes
      where schemaname = 'public' and tablename = 'social_workout_posts';
    `);
    expect(indexes.rows.map((row) => row.indexname)).toContain(
      'social_workout_posts_media_asset_unique',
    );
  });

  it('enforces the foreign key, unique binding and delete detachment', async () => {
    const userId = randomUUID();
    const assetId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Workout Media');`,
      [userId, `workout-media-${randomUUID()}@example.com`],
    );
    await pool.query(
      `insert into social_media_assets
       (id, user_id, asset_type, state, state_version, idempotency_key,
        request_hash)
       values ($1, $2, 'workout_post_image', 'upload_pending', 1, $3, $4);`,
      [assetId, userId, `migration-${randomUUID()}`, 'a'.repeat(64)],
    );

    await expect(
      pool.query(
        `insert into social_workout_posts
         (user_id, source_workout_revision, snapshot, media_asset_id,
          idempotency_key)
         values ($1, 1, '{"schemaVersion":1}'::jsonb, $2, $3);`,
        [userId, randomUUID(), `missing-${randomUUID()}`],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    const firstPostId = randomUUID();
    await pool.query(
      `insert into social_workout_posts
       (id, user_id, source_workout_revision, snapshot, media_asset_id,
        idempotency_key)
       values ($1, $2, 1, '{"schemaVersion":1}'::jsonb, $3, $4);`,
      [firstPostId, userId, assetId, `first-${randomUUID()}`],
    );
    await expect(
      pool.query(
        `insert into social_workout_posts
         (user_id, source_workout_revision, snapshot, media_asset_id,
          idempotency_key)
         values ($1, 1, '{"schemaVersion":1}'::jsonb, $2, $3);`,
        [userId, assetId, `second-${randomUUID()}`],
      ),
    ).rejects.toMatchObject({ code: '23505' });

    await pool.query('delete from social_media_assets where id = $1;', [
      assetId,
    ]);
    const detached = await pool.query<{ media_asset_id: string | null }>(
      'select media_asset_id from social_workout_posts where id = $1;',
      [firstPostId],
    );
    expect(detached.rows[0]?.media_asset_id).toBeNull();
  });
});
