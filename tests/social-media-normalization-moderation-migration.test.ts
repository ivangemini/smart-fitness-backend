import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName =
  'smart_fitness_backend_media_normalization_moderation_test';

runTests('social media normalization and moderation migration', () => {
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

  it('stores only private normalized metadata and bounded moderation signals', async () => {
    const columns = await pool.query<{ column_name: string }>(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'social_media_assets';
    `);
    const names = columns.rows.map((row) => row.column_name);
    expect(names).toEqual(
      expect.arrayContaining([
        'normalization_version',
        'normalized_master_object_key',
        'normalized_sha256',
        'media_classifier_signals',
        'media_fitness_contexts',
        'media_risk_contexts',
        'ocr_text_hash',
        'ocr_text_length',
        'ocr_moderation_decision',
        'media_moderation_decision',
        'media_moderation_reason_codes',
        'media_moderation_failure_code',
        'normalized_at',
        'moderated_at',
      ]),
    );
    expect(names).not.toEqual(
      expect.arrayContaining([
        'normalized_bytes',
        'ocr_text',
        'raw_provider_response',
        'estimated_age',
        'chain_of_thought',
      ]),
    );
  });

  it('accepts a private allow result and rejects public keys or inconsistent metadata', async () => {
    const userId = randomUUID();
    const assetId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'Moderated Media Owner');`,
      [userId, `moderated-media-${randomUUID()}@example.com`],
    );
    const insert = `insert into social_media_assets
      (id, user_id, asset_type, state, state_version, idempotency_key,
       request_hash, quarantine_object_key, upload_expires_at,
       declared_media_type, declared_byte_size, upload_attempt_count,
       validation_version, validated_media_type, validated_byte_size,
       source_width, source_height, source_pixel_count, source_sha256,
       quarantined_at, normalization_version, normalized_master_object_key,
       normalized_media_type, normalized_byte_size, normalized_width,
       normalized_height, normalized_pixel_count, normalized_sha256,
       normalized_at, media_moderation_schema_version,
       media_moderation_policy_version, media_classifier_parser_version,
       media_ocr_parser_version, media_classifier_signals,
       media_fitness_contexts, media_risk_contexts, ocr_text_hash,
       ocr_text_length, ocr_moderation_decision,
       ocr_moderation_reason_codes, media_moderation_decision,
       media_moderation_reason_codes, media_moderation_attempts,
       media_moderation_latency_ms, moderated_at)`;
    const values = `values
      ($1, $2, 'avatar', 'quarantined', 4, 'moderated-media-0001', $3,
       $4, now() + interval '10 minutes', 'image/jpeg', 1024, 1,
       1, 'image/jpeg', 1024, 40, 30, 1200, $5, now(),
       1, $6, 'image/jpeg', 800, 40, 30, 1200, $7, now(),
       1, 'social-image-v1', 1, 1, '[]'::jsonb,
       '["adult_gym_photo"]'::jsonb, '[]'::jsonb, $8, 8, 'allow',
       '[]'::jsonb, 'allow', '[]'::jsonb, 2, 20, now())`;
    const params = [
      assetId,
      userId,
      'a'.repeat(64),
      `private/quarantine/v1/${userId}/${assetId}/source`,
      'b'.repeat(64),
      `private/moderation/v1/${userId}/${assetId}/${'c'.repeat(64)}.jpg`,
      'c'.repeat(64),
      'd'.repeat(64),
    ];
    await pool.query(`${insert} ${values};`, params);

    const publicKeyParams = [randomUUID(), ...params.slice(1)];
    publicKeyParams[5] = 'public/media/master.jpg';
    await expect(
      pool.query(
        `${insert} ${values.replace(
          'moderated-media-0001',
          'moderated-media-0002',
        )};`,
        publicKeyParams,
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `${insert} ${values
          .replace('moderated-media-0001', 'moderated-media-0003')
          .replace('1200, $7', '1199, $7')};`,
        [randomUUID(), ...params.slice(1)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query(
        `${insert} ${values
          .replace('moderated-media-0001', 'moderated-media-0004')
          .replace(
            "'allow', '[]'::jsonb, 2, 20",
            "'reject', '[]'::jsonb, 2, 20",
          )};`,
        [randomUUID(), ...params.slice(1)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('permits media_ocr text moderation and bounded stale-worker recovery reason', async () => {
    const userId = randomUUID();
    await pool.query(
      `insert into users (id, email, password_hash, display_name)
       values ($1, $2, 'hash', 'OCR Owner');`,
      [userId, `ocr-${randomUUID()}@example.com`],
    );
    await pool.query(
      `insert into social_content_moderation_runs
       (user_id, surface, submission_key, content_hash, schema_version,
        policy_version, category_results, decision, reason_codes, attempts,
        latency_ms, terminal_state)
       values ($1, 'media_ocr', 'asset:ocr:v1', $2, 1, 'social-text-v1',
        '[]'::jsonb, 'allow', '[]'::jsonb, 1, 3, 'completed');`,
      [userId, 'e'.repeat(64)],
    );
    await pool.query(
      `insert into social_media_assets
       (user_id, asset_type, state, state_version, idempotency_key,
        request_hash, state_reason_code)
       values ($1, 'avatar', 'quarantined', 4, 'recovered-media-0001', $2,
        'worker_lease_expired');`,
      [userId, 'f'.repeat(64)],
    );
    await expect(
      pool.query(
        `insert into social_media_assets
         (user_id, asset_type, state, state_version, idempotency_key,
          request_hash, state_reason_code)
         values ($1, 'avatar', 'quarantined', 4, 'bad-recovery-000001', $2,
          'processing_failed');`,
        [userId, '0'.repeat(64)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
