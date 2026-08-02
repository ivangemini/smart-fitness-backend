import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_media_cleanup_migration_test';

runTests('social media retention cleanup migration', () => {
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

  it('creates bounded operational, legal-hold, and immutable audit tables', async () => {
    const tables = await pool.query<{ table_name: string }>(`
      select table_name from information_schema.tables
      where table_schema = 'public'
        and table_name in (
          'social_media_cleanup_operations',
          'social_media_legal_holds',
          'social_media_cleanup_events'
        )
      order by table_name;
    `);
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      'social_media_cleanup_events',
      'social_media_cleanup_operations',
      'social_media_legal_holds',
    ]);

    const indexes = await pool.query<{ indexname: string }>(`
      select indexname from pg_indexes
      where schemaname = 'public'
        and tablename in (
          'social_media_cleanup_operations',
          'social_media_legal_holds',
          'social_media_cleanup_events'
        );
    `);
    expect(indexes.rows.map((row) => row.indexname)).toEqual(
      expect.arrayContaining([
        'social_media_cleanup_operations_asset_target_unique',
        'social_media_cleanup_operations_due_idx',
        'social_media_cleanup_operations_lease_idx',
        'social_media_legal_holds_expiry_idx',
        'social_media_cleanup_events_asset_created_idx',
      ]),
    );
  });

  it('materializes exact lifecycle deadlines and refreshes stale claims', async () => {
    const userId = randomUUID();
    const assetId = randomUUID();
    const createdAt = new Date('2026-08-02T10:00:00.000Z');
    const expiresAt = new Date('2026-08-02T10:15:00.000Z');
    await pool.query(
      `insert into users (id, email, password_hash, display_name, created_at, updated_at)
       values ($1, $2, 'hash', 'Cleanup Owner', $3, $3);`,
      [userId, `cleanup-${randomUUID()}@example.com`, createdAt],
    );
    await pool.query(
      `insert into social_media_assets (
         id, user_id, asset_type, state, state_version, idempotency_key,
         request_hash, quarantine_object_key, upload_expires_at,
         declared_media_type, declared_byte_size, created_at, updated_at,
         last_transition_at
       ) values (
         $1, $2, 'avatar', 'upload_pending', 1, $3, $4,
         $5, $6, 'image/png', 16, $7, $7, $7
       );`,
      [
        assetId,
        userId,
        `cleanup-${randomUUID()}`,
        'a'.repeat(64),
        `private/quarantine/v1/${userId}/${assetId}/source.png`,
        expiresAt,
        createdAt,
      ],
    );
    const initial = await pool.query<{
      target: string;
      status: string;
      due_at: Date;
      expected_state_version: number;
    }>(
      `select target, status, due_at, expected_state_version
       from social_media_cleanup_operations where asset_id = $1;`,
      [assetId],
    );
    expect(initial.rows).toEqual([
      {
        target: 'private_origins',
        status: 'pending',
        due_at: expiresAt,
        expected_state_version: 1,
      },
    ]);

    const token = randomUUID();
    await pool.query(
      `update social_media_cleanup_operations set
         status = 'claimed', claim_token = $1,
         claim_lease_expires_at = $2, attempt_count = 1
       where asset_id = $3 and target = 'private_origins';`,
      [token, new Date('2026-08-02T10:20:00.000Z'), assetId],
    );
    await pool.query(
      `update social_media_assets set
         state = 'failed', state_version = 2,
         state_reason_code = 'upload_expired', retention_until = $1,
         failed_at = $1, updated_at = $1, last_transition_at = $1
       where id = $2;`,
      [expiresAt, assetId],
    );
    const refreshed = await pool.query<{
      status: string;
      due_at: Date;
      expected_state_version: number;
      claim_token: string | null;
    }>(
      `select status, due_at, expected_state_version, claim_token
       from social_media_cleanup_operations where asset_id = $1;`,
      [assetId],
    );
    expect(refreshed.rows).toEqual([
      {
        status: 'pending',
        due_at: expiresAt,
        expected_state_version: 2,
        claim_token: null,
      },
    ]);
  });

  it('keeps audit rows immutable while account deletion cascades controls', async () => {
    const userId = randomUUID();
    const assetId = randomUUID();
    const now = new Date('2026-08-02T11:00:00.000Z');
    await pool.query(
      `insert into users (id, email, password_hash, display_name, created_at, updated_at)
       values ($1, $2, 'hash', 'Audit Owner', $3, $3);`,
      [userId, `audit-${randomUUID()}@example.com`, now],
    );
    await pool.query(
      `insert into social_media_assets (
         id, user_id, asset_type, state, state_version, idempotency_key,
         request_hash, state_reason_code, retention_until, created_at,
         updated_at, last_transition_at, failed_at
       ) values (
         $1, $2, 'avatar', 'failed', 1, $3, $4,
         'processing_failed', $5, $5, $5, $5, $5
       );`,
      [assetId, userId, `audit-${randomUUID()}`, 'b'.repeat(64), now],
    );
    const operation = await pool.query<{ id: string }>(
      `select id from social_media_cleanup_operations
       where asset_id = $1 and target = 'private_origins';`,
      [assetId],
    );
    const operationId = operation.rows[0]?.id;
    expect(operationId).toBeDefined();
    await pool.query(
      `insert into social_media_legal_holds
       (asset_id, reason_code, hold_until, created_at, updated_at)
       values ($1, 'preservation_order', $2, $3, $3);`,
      [assetId, new Date(now.getTime() + 86_400_000), now],
    );
    await pool.query(
      `insert into social_media_cleanup_events (
         operation_id, asset_id, target, event_type,
         state_version, attempt_count, created_at
       ) values ($1, $2, 'private_origins', 'claimed', 1, 1, $3);`,
      [operationId, assetId, now],
    );
    await expect(
      pool.query(
        `update social_media_cleanup_events set event_type = 'completed'
         where operation_id = $1;`,
        [operationId],
      ),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      pool.query(
        'delete from social_media_cleanup_events where operation_id = $1;',
        [operationId],
      ),
    ).rejects.toMatchObject({ code: '55000' });

    await pool.query('delete from users where id = $1;', [userId]);
    const remaining = await pool.query<{
      operations: string;
      holds: string;
    }>(
      `select
         (select count(*)::text from social_media_cleanup_operations
          where asset_id = $1) operations,
         (select count(*)::text from social_media_legal_holds
          where asset_id = $1) holds;`,
      [assetId],
    );
    expect(remaining.rows[0]).toEqual({ operations: '0', holds: '0' });
    const audit = await pool.query<{ count: string }>(
      `select count(*)::text as count from social_media_cleanup_events
       where asset_id = $1;`,
      [assetId],
    );
    expect(audit.rows[0]?.count).toBe('1');
  });
});
