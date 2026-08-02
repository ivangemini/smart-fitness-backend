import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_media_approved_delivery_test';

const variant = (assetId: string, name: string, size: number) => {
  const contentHash = name.padEnd(64, 'a').slice(0, 64);
  return {
    width: size,
    height: size,
    mimeType: 'image/jpeg',
    contentHash,
    url: `https://media.test.invalid/public/social-media/v1/${randomUUID()}/${assetId}/${name}/${contentHash}.jpg`,
  };
};

const descriptor = (assetId: string) => ({
  schemaVersion: 1,
  assetId,
  assetType: 'avatar',
  width: 512,
  height: 512,
  aspectRatio: 1,
  placeholder: { type: 'average_color', value: '#123456' },
  variants: {
    avatar_64: variant(assetId, 'avatar_64', 64),
    avatar_128: variant(assetId, 'avatar_128', 128),
    avatar_256: variant(assetId, 'avatar_256', 256),
    avatar_512: variant(assetId, 'avatar_512', 512),
  },
});

runTests('social media approved delivery migration', () => {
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

  it('adds delivery lifecycle metadata and cleanup indexes without bytes', async () => {
    const columns = await pool.query<{ column_name: string }>(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'social_media_assets';
    `);
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'delivery_version',
        'delivery_started_at',
        'delivery_generated_at',
        'origin_cleanup_at',
        'delivery_cleanup_at',
      ]),
    );
    expect(columns.rows.map((row) => row.column_name)).not.toEqual(
      expect.arrayContaining(['derivative_bytes', 'placeholder_bytes']),
    );
    const indexes = await pool.query<{ indexname: string }>(`
      select indexname from pg_indexes
      where schemaname = 'public' and tablename = 'social_media_assets';
    `);
    expect(indexes.rows.map((row) => row.indexname)).toEqual(
      expect.arrayContaining([
        'social_media_assets_delivery_candidate_idx',
        'social_media_assets_cleanup_candidate_idx',
      ]),
    );
  });

  it('accepts only approved allow assets with the exact bounded descriptor set', async () => {
    const userId = randomUUID();
    const assetId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Delivery Owner');`,
      [userId, `delivery-${randomUUID()}@example.com`],
    );
    const insert = `insert into social_media_assets
      (id, user_id, asset_type, state, state_version, idempotency_key,
       request_hash, normalization_version, normalized_master_object_key,
       normalized_media_type, normalized_byte_size, normalized_width,
       normalized_height, normalized_pixel_count, normalized_sha256,
       normalized_at, media_moderation_schema_version,
       media_moderation_policy_version, media_classifier_parser_version,
       media_ocr_parser_version, media_moderation_decision,
       media_moderation_attempts, media_moderation_latency_ms, moderated_at,
       delivery_version, delivery_started_at, delivery_generated_at,
       public_descriptor, approved_at)`;
    const values = `values
      ($1, $2, 'avatar', 'approved', 6, $3, $4, 1, $5, 'image/jpeg',
       1024, 512, 512, 262144, $6, now() - interval '3 minutes',
       1, 'social-image-v1', 1, 1, 'allow', 2, 20,
       now() - interval '2 minutes', 1, now() - interval '90 seconds',
       now() - interval '60 seconds', $7::jsonb, now())`;
    const params = [
      assetId,
      userId,
      'approved-delivery-0001',
      'a'.repeat(64),
      `private/moderation/v1/${userId}/${assetId}/${'b'.repeat(64)}.jpg`,
      'b'.repeat(64),
      JSON.stringify(descriptor(assetId)),
    ];
    await pool.query(`${insert} ${values};`, params);

    const missingVariantAssetId = randomUUID();
    const missingVariant = descriptor(missingVariantAssetId);
    delete (missingVariant.variants as Partial<typeof missingVariant.variants>)
      .avatar_64;
    await expect(
      pool.query(
        `${insert} ${values.replace(
          'approved-delivery-0001',
          'approved-delivery-0002',
        )};`,
        [
          missingVariantAssetId,
          userId,
          'approved-delivery-0002',
          'c'.repeat(64),
          `private/moderation/v1/${userId}/${missingVariantAssetId}/${'d'.repeat(64)}.jpg`,
          'd'.repeat(64),
          JSON.stringify(missingVariant),
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('tracks partial generation and rejects invalid cleanup ordering', async () => {
    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Partial Delivery Owner');`,
      [userId, `partial-delivery-${randomUUID()}@example.com`],
    );
    await pool.query(
      `insert into social_media_assets
       (user_id, asset_type, state, state_version, idempotency_key,
        request_hash, normalization_version, normalized_master_object_key,
        normalized_media_type, normalized_byte_size, normalized_width,
        normalized_height, normalized_pixel_count, normalized_sha256,
        normalized_at, media_moderation_schema_version,
        media_moderation_policy_version, media_classifier_parser_version,
        media_ocr_parser_version, media_moderation_decision,
        media_moderation_attempts, media_moderation_latency_ms, moderated_at,
        delivery_version, delivery_started_at)
       values ($1, 'avatar', 'quarantined', 6, 'partial-delivery-0001', $2,
        1, $3, 'image/jpeg', 1024, 64, 64, 4096, $4, now() - interval '2 minutes',
        1, 'social-image-v1', 1, 1, 'allow', 1, 5,
        now() - interval '90 seconds', 1, now() - interval '60 seconds');`,
      [
        userId,
        'e'.repeat(64),
        `private/moderation/v1/${userId}/${randomUUID()}/${'f'.repeat(64)}.jpg`,
        'f'.repeat(64),
      ],
    );
    await expect(
      pool.query(
        `update social_media_assets
         set state = 'deleted', state_reason_code = 'user_deleted',
             delivery_cleanup_at = delivery_started_at - interval '1 second'
         where user_id = $1;`,
        [userId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
