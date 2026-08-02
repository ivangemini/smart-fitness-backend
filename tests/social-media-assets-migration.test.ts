import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_media_assets_migration_test';

runTests('social media assets migration', () => {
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

  it('creates metadata-only columns, bounded indexes, and account cascade', async () => {
    const columns = await pool.query<{ column_name: string }>(`
      select column_name
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'social_media_assets'
      order by ordinal_position;
    `);
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'id',
      'user_id',
      'asset_type',
      'state',
      'lifecycle_version',
      'state_version',
      'idempotency_key',
      'request_hash',
      'state_reason_code',
      'processing_token',
      'processing_lease_expires_at',
      'public_descriptor',
      'retention_until',
      'created_at',
      'updated_at',
      'last_transition_at',
      'quarantined_at',
      'processing_started_at',
      'review_required_at',
      'approved_at',
      'rejected_at',
      'failed_at',
      'deleted_at',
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
      'normalization_version',
      'normalized_master_object_key',
      'normalized_media_type',
      'normalized_byte_size',
      'normalized_width',
      'normalized_height',
      'normalized_pixel_count',
      'normalized_sha256',
      'media_moderation_schema_version',
      'media_moderation_policy_version',
      'media_classifier_parser_version',
      'media_ocr_parser_version',
      'media_classifier_provider_identifier',
      'media_classifier_model_identifier',
      'media_ocr_provider_identifier',
      'media_ocr_model_identifier',
      'media_classifier_signals',
      'media_fitness_contexts',
      'media_risk_contexts',
      'ocr_text_hash',
      'ocr_text_length',
      'ocr_moderation_decision',
      'ocr_moderation_reason_codes',
      'media_moderation_decision',
      'media_moderation_reason_codes',
      'media_moderation_failure_code',
      'media_moderation_attempts',
      'media_moderation_latency_ms',
      'normalized_at',
      'moderated_at',
    ]);
    expect(columns.rows.map((row) => row.column_name)).not.toEqual(
      expect.arrayContaining(['bytes', 'image_bytes', 'binary_data']),
    );

    const indexes = await pool.query<{ indexname: string }>(`
      select indexname from pg_indexes
      where schemaname = 'public' and tablename = 'social_media_assets';
    `);
    expect(indexes.rows.map((row) => row.indexname)).toEqual(
      expect.arrayContaining([
        'social_media_assets_owner_idempotency_unique',
        'social_media_assets_owner_state_updated_idx',
        'social_media_assets_upload_expiry_idx',
        'social_media_assets_processing_lease_idx',
        'social_media_assets_retention_idx',
        'social_media_assets_moderation_candidate_idx',
      ]),
    );

    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Media Owner');`,
      [userId, `media-${randomUUID()}@example.com`],
    );
    await pool.query(
      `insert into social_media_assets
       (user_id, asset_type, idempotency_key, request_hash)
       values ($1, 'avatar', 'media-request-00000001', $2);`,
      [userId, 'a'.repeat(64)],
    );
    await expect(
      pool.query(
        `insert into social_media_assets
         (user_id, asset_type, idempotency_key, request_hash)
         values ($1, 'workout_post_image', 'media-request-00000001', $2);`,
        [userId, 'b'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23505' });

    await pool.query('delete from users where id = $1;', [userId]);
    const remaining = await pool.query<{ count: string }>(
      'select count(*)::text as count from social_media_assets;',
    );
    expect(remaining.rows[0]?.count).toBe('0');
  });

  it('enforces versioned state, worker lease, reason, descriptor, and retention rules', async () => {
    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Lifecycle Owner');`,
      [userId, `lifecycle-${randomUUID()}@example.com`],
    );
    const baseInsert = `insert into social_media_assets
      (user_id, asset_type, state, lifecycle_version, state_version,
       idempotency_key, request_hash, state_reason_code, processing_token,
       processing_lease_expires_at, public_descriptor, retention_until,
       last_transition_at)`;

    await expect(
      pool.query(
        `${baseInsert}
         values ($1, 'avatar', 'processing', 1, 2, 'bad-worker-00000001', $2,
          null, null, null, null, null, now());`,
        [userId, 'a'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `${baseInsert}
         values ($1, 'avatar', 'rejected', 1, 3, 'bad-reason-00000001', $2,
          null, null, null, null, null, now());`,
        [userId, 'b'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `${baseInsert}
         values ($1, 'avatar', 'approved', 1, 4, 'bad-descriptor-0001', $2,
          null, null, null, null, null, now());`,
        [userId, 'c'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `${baseInsert}
         values ($1, 'avatar', 'upload_pending', 2, 1, 'bad-version-0000001', $2,
          null, null, null, null, null, now());`,
        [userId, 'd'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `${baseInsert}
         values ($1, 'avatar', 'upload_pending', 1, 1, 'bad-retention-00001', $2,
          null, null, null, null, now() - interval '1 hour', now());`,
        [userId, 'e'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    const processingToken = randomUUID();
    await pool.query(
      `${baseInsert}
       values ($1, 'workout_post_image', 'processing', 1, 2,
        'valid-worker-0000001', $2, null, $3, now() + interval '5 minutes',
        null, null, now());`,
      [userId, 'f'.repeat(64), processingToken],
    );
    const descriptor = {
      schemaVersion: 1,
      assetId: randomUUID(),
      assetType: 'avatar',
      width: 64,
      height: 64,
      aspectRatio: 1,
      placeholder: { type: 'blurhash', value: 'LEHV6nWB2yk8pyo0adR*' },
      variants: {},
    };
    await pool.query(
      `${baseInsert}
       values ($1, 'avatar', 'approved', 1, 4, 'valid-approved-00001', $2,
        null, null, null, $3::jsonb, null, now());`,
      [userId, '0'.repeat(64), JSON.stringify(descriptor)],
    );
  });
});
