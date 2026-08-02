import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_profile_managed_avatar_test';

runTests('social profile managed avatar migration', () => {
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
      where table_schema = 'public' and table_name = 'social_profiles';
    `);
    expect(columns.rows.map((row) => row.column_name)).toContain(
      'avatar_media_asset_id',
    );
    expect(columns.rows.map((row) => row.column_name)).not.toEqual(
      expect.arrayContaining(['avatar_bytes', 'image_bytes']),
    );

    const constraints = await pool.query<{ conname: string }>(`
      select conname from pg_constraint
      where conrelid = 'social_profiles'::regclass;
    `);
    expect(constraints.rows.map((row) => row.conname)).toContain(
      'social_profiles_avatar_media_asset_fk',
    );

    const indexes = await pool.query<{ indexname: string }>(`
      select indexname from pg_indexes
      where schemaname = 'public' and tablename = 'social_profiles';
    `);
    expect(indexes.rows.map((row) => row.indexname)).toContain(
      'social_profiles_avatar_media_asset_unique',
    );
  });

  it('enforces the media foreign key and unique asset binding', async () => {
    const firstUser = randomUUID();
    const secondUser = randomUUID();
    const assetId = randomUUID();
    for (const [id, suffix] of [
      [firstUser, 'one'],
      [secondUser, 'two'],
    ] as const) {
      await pool.query(
        `insert into users (id, email, password_hash, display_name)
         values ($1, $2, 'hash', 'Managed Avatar');`,
        [id, `managed-avatar-${suffix}-${randomUUID()}@example.com`],
      );
      await pool.query(
        `insert into social_profiles
         (user_id, username, display_name, visibility)
         values ($1, $2, 'Managed Avatar', 'public');`,
        [id, `managed_avatar_${suffix}`],
      );
    }

    await expect(
      pool.query(
        `update social_profiles set avatar_media_asset_id = $1
         where user_id = $2;`,
        [assetId, firstUser],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    await pool.query(
      `insert into social_media_assets
       (id, user_id, asset_type, state, state_version, idempotency_key,
        request_hash)
       values ($1, $2, 'avatar', 'upload_pending', 1, $3, $4);`,
      [assetId, firstUser, `migration-${randomUUID()}`, 'a'.repeat(64)],
    );
    await pool.query(
      `update social_profiles set avatar_media_asset_id = $1
       where user_id = $2;`,
      [assetId, firstUser],
    );
    await expect(
      pool.query(
        `update social_profiles set avatar_media_asset_id = $1
         where user_id = $2;`,
        [assetId, secondUser],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });
});
