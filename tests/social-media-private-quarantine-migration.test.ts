import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_private_quarantine_migration_test';

runTests('social media private quarantine migration', () => {
  let testUrl: URL;
  let adminPool: Pool;
  let pool: Pool;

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
    if (!rows[0]?.exists)
      await adminPool.query(`create database ${databaseName};`);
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

  it('adds only bounded metadata and an expiry recovery index', async () => {
    const columns = await pool.query<{ column_name: string }>(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'social_media_assets';
    `);
    const names = columns.rows.map((row) => row.column_name);
    expect(names).toEqual(
      expect.arrayContaining([
        'quarantine_object_key',
        'upload_expires_at',
        'declared_media_type',
        'declared_byte_size',
        'upload_attempt_count',
        'validation_version',
        'validated_media_type',
        'validated_byte_size',
        'source_width',
        'source_height',
        'source_pixel_count',
        'source_sha256',
      ]),
    );
    expect(names).not.toEqual(
      expect.arrayContaining(['bytes', 'image_bytes', 'binary_data']),
    );

    const indexes = await pool.query<{ indexname: string }>(`
      select indexname from pg_indexes
      where schemaname = 'public' and tablename = 'social_media_assets';
    `);
    expect(indexes.rows.map((row) => row.indexname)).toContain(
      'social_media_assets_upload_expiry_idx',
    );
  });

  it('enforces private namespace, accepted media types, byte limits, and atomic metadata', async () => {
    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Private Upload Owner');`,
      [userId, `private-upload-${randomUUID()}@example.com`],
    );
    const insert = `insert into social_media_assets
      (user_id, asset_type, idempotency_key, request_hash,
       quarantine_object_key, upload_expires_at, declared_media_type,
       declared_byte_size, upload_attempt_count)`;

    await pool.query(
      `${insert} values
       ($1, 'avatar', 'valid-upload-0000001', $2,
        $3, now() + interval '10 minutes', 'image/heic', 1024, 1);`,
      [
        userId,
        'a'.repeat(64),
        `private/quarantine/v1/${userId}/${randomUUID()}/source`,
      ],
    );
    await expect(
      pool.query(
        `${insert} values
         ($1, 'avatar', 'public-upload-000001', $2,
          'public/assets/source', now() + interval '10 minutes',
          'image/jpeg', 1024, 1);`,
        [userId, 'b'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `${insert} values
         ($1, 'avatar', 'gif-upload-00000001', $2,
          $3, now() + interval '10 minutes', 'image/gif', 1024, 1);`,
        [
          userId,
          'c'.repeat(64),
          `private/quarantine/v1/${userId}/${randomUUID()}/source`,
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `insert into social_media_assets
         (user_id, asset_type, idempotency_key, request_hash,
          quarantine_object_key, upload_attempt_count)
         values ($1, 'avatar', 'partial-upload-00001', $2,
          $3, 1);`,
        [
          userId,
          'd'.repeat(64),
          `private/quarantine/v1/${userId}/${randomUUID()}/source`,
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('enforces atomic validated dimensions, pixels, hash, and validation version', async () => {
    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Validated Upload Owner');`,
      [userId, `validated-upload-${randomUUID()}@example.com`],
    );
    const objectKey = `private/quarantine/v1/${userId}/${randomUUID()}/source`;
    const base = `insert into social_media_assets
      (user_id, asset_type, state, state_version, idempotency_key, request_hash,
       quarantine_object_key, upload_expires_at, declared_media_type,
       declared_byte_size, upload_attempt_count, validation_version,
       validated_media_type, validated_byte_size, source_width, source_height,
       source_pixel_count, source_sha256, quarantined_at)`;
    await pool.query(
      `${base} values
       ($1, 'workout_post_image', 'quarantined', 2, 'validated-upload-0001', $2,
        $3, now() + interval '10 minutes', 'image/png', 2048, 1, 1,
        'image/png', 2048, 40, 30, 1200, $4, now());`,
      [userId, 'e'.repeat(64), objectKey, 'f'.repeat(64)],
    );
    await expect(
      pool.query(
        `${base} values
         ($1, 'workout_post_image', 'quarantined', 2, 'bad-pixels-00000001', $2,
          $3, now() + interval '10 minutes', 'image/png', 2048, 1, 1,
          'image/png', 2048, 40, 30, 1199, $4, now());`,
        [userId, '1'.repeat(64), objectKey, '2'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `${base} values
         ($1, 'avatar', 'quarantined', 2, 'bad-version-0000001', $2,
          $3, now() + interval '10 minutes', 'image/jpeg', 2048, 1, 2,
          'image/jpeg', 2048, 40, 30, 1200, $4, now());`,
        [userId, '3'.repeat(64), objectKey, '4'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
