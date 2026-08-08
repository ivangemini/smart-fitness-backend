import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import {
  createDataAccessExportAuditMetadata,
  type DataAccessExportAuditMetadata,
} from '../src/privacy/data-access-export-audit.js';
import {
  DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  type DataAccessExportPreparationRequest,
} from '../src/privacy/data-access-export-preparation.js';
import { DataAccessExportRequestRepository } from '../src/repositories/data-access-export-request-repository.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_request_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

const request = (
  surfaceIds: DataAccessExportPreparationRequest['surfaceIds'],
): DataAccessExportPreparationRequest => ({
  schemaVersion: DATA_ACCESS_EXPORT_PREPARATION_SCHEMA_VERSION,
  format: 'json_v1',
  surfaceIds,
});

runTests('data-access export request PostgreSQL persistence', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  const pool = testDatabaseUrl
    ? new Pool({ connectionString: testDatabaseUrl.toString() })
    : null;
  const database = testDatabaseUrl
    ? createDatabase(testDatabaseUrl.toString())
    : null;

  beforeAll(async () => {
    if (!adminPool || !pool || !testDatabaseUrl) return;
    const { rows } = await adminPool.query<{ exists: boolean }>(
      'select exists (select 1 from pg_database where datname = $1) as exists;',
      [databaseName],
    );
    if (!rows[0]?.exists) {
      await adminPool.query(`create database ${databaseName};`);
    }
    await pool.query(
      'drop schema if exists public cascade; create schema public;',
    );
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: testDatabaseUrl.toString() },
      stdio: 'inherit',
    });
  }, 120_000);

  beforeEach(async () => {
    await pool?.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    await database?.pool.end();
    await pool?.end();
    await adminPool?.end();
  });

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportRequestRepository(database.db);
  };

  const insertUser = async (label: string): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(users).values({
      id,
      email: `${label}-${randomUUID()}@example.com`,
      passwordHash: `password-hash-${randomUUID()}`,
      displayName: label,
    });
    return id;
  };

  const metadata = (input: {
    userId: string;
    requestReference?: string;
    idempotencyKey?: string | null;
    surfaceIds?: DataAccessExportPreparationRequest['surfaceIds'];
    createdAt?: Date;
  }): DataAccessExportAuditMetadata => {
    const createdAt = input.createdAt ?? new Date('2026-08-08T09:45:01.000Z');
    const value = createDataAccessExportAuditMetadata({
      userId: input.userId,
      requestReference: input.requestReference ?? `export-${randomUUID()}`,
      request: request(
        input.surfaceIds ?? [
          'profile_and_account_metadata',
          'progress_measurements_and_weight',
        ],
      ),
      identityReverifiedAt: new Date(createdAt.getTime() - 1_000),
      createdAt,
      idempotencyKey: input.idempotencyKey,
    });
    if (!value) throw new Error('Test audit metadata was invalid');
    return value;
  };

  it('creates once and replays the canonical request after committed response loss', async () => {
    const userId = await insertUser('replay-owner');
    const firstMetadata = metadata({
      userId,
      requestReference: 'export-replay-canonical',
      idempotencyKey: 'retry-key-replay-0001',
    });
    const retryMetadata = metadata({
      userId,
      requestReference: 'export-replay-client-new-reference',
      idempotencyKey: 'retry-key-replay-0001',
    });

    const first = await repository().createOrReplay(firstMetadata);
    const retry = await repository().createOrReplay(retryMetadata);

    expect(first.status).toBe('created');
    expect(retry.status).toBe('replay');
    if (retry.status === 'replay') {
      expect(retry.row.requestReference).toBe('export-replay-canonical');
      expect(retry.row.userId).toBe(userId);
    }
    const rows = await pool?.query<{ count: string }>(
      'select count(*)::text as count from data_access_export_requests where user_id = $1;',
      [userId],
    );
    expect(rows?.rows[0]?.count).toBe('1');
  });

  it('returns deterministic conflict for the same keyed identity with a different request fingerprint', async () => {
    const userId = await insertUser('conflict-owner');
    const key = 'retry-key-conflict-0001';
    const first = metadata({ userId, idempotencyKey: key });
    const changed = metadata({
      userId,
      idempotencyKey: key,
      surfaceIds: ['profile_and_account_metadata'],
    });

    expect((await repository().createOrReplay(first)).status).toBe('created');
    expect(await repository().createOrReplay(changed)).toEqual({
      status: 'conflict',
      code: 'idempotency_key_reused',
    });
  });

  it('converges concurrent keyed retries onto one durable row', async () => {
    const userId = await insertUser('concurrent-owner');
    const value = metadata({
      userId,
      requestReference: 'export-concurrent-canonical',
      idempotencyKey: 'retry-key-concurrent-0001',
    });

    const results = await Promise.all(
      Array.from({ length: 8 }, () => repository().createOrReplay(value)),
    );

    expect(
      results.filter((result) => result.status === 'created'),
    ).toHaveLength(1);
    expect(results.filter((result) => result.status === 'replay')).toHaveLength(
      7,
    );
    expect(
      results.every(
        (result) =>
          result.status !== 'conflict' &&
          result.row.requestReference === 'export-concurrent-canonical',
      ),
    ).toBe(true);
  });

  it('keeps reads and keyed uniqueness owner-scoped', async () => {
    const firstUserId = await insertUser('owner-a');
    const secondUserId = await insertUser('owner-b');
    const rawKey = 'retry-key-owner-scope-0001';
    const first = metadata({
      userId: firstUserId,
      requestReference: 'export-owner-a',
      idempotencyKey: rawKey,
    });
    const second = metadata({
      userId: secondUserId,
      requestReference: 'export-owner-b',
      idempotencyKey: rawKey,
    });

    expect(first.idempotencyKeyHash).not.toBe(second.idempotencyKeyHash);
    expect((await repository().createOrReplay(first)).status).toBe('created');
    expect((await repository().createOrReplay(second)).status).toBe('created');

    expect(
      await repository().getOwnedByRequestReference(
        firstUserId,
        'export-owner-b',
      ),
    ).toBeNull();
    expect(
      await repository().getOwnedByRequestReference(
        secondUserId,
        'export-owner-a',
      ),
    ).toBeNull();
    expect(
      await repository().getOwnedByIdempotencyKeyHash(
        firstUserId,
        second.idempotencyKeyHash!,
      ),
    ).toBeNull();
  });

  it('allows multiple unkeyed requests instead of implicit fingerprint dedupe', async () => {
    const userId = await insertUser('unkeyed-owner');
    const first = metadata({ userId, requestReference: 'export-unkeyed-a' });
    const second = metadata({ userId, requestReference: 'export-unkeyed-b' });

    expect(first.requestFingerprint).toBe(second.requestFingerprint);
    expect(first.idempotencyKeyHash).toBeNull();
    expect((await repository().createOrReplay(first)).status).toBe('created');
    expect((await repository().createOrReplay(second)).status).toBe('created');

    const rows = await pool?.query<{ count: string }>(
      'select count(*)::text as count from data_access_export_requests where user_id = $1;',
      [userId],
    );
    expect(rows?.rows[0]?.count).toBe('2');
  });

  it('cascades owner-bound audit rows when the account is deleted', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await insertUser('cascade-owner');
    await repository().createOrReplay(
      metadata({ userId, idempotencyKey: 'retry-key-cascade-0001' }),
    );

    await pool.query('delete from users where id = $1;', [userId]);
    const rows = await pool.query<{ count: string }>(
      'select count(*)::text as count from data_access_export_requests where user_id = $1;',
      [userId],
    );
    expect(rows.rows[0]?.count).toBe('0');
  });

  it('stores only the reviewed bounded audit columns', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const { rows } = await pool.query<{ column_name: string }>(`
      select column_name
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'data_access_export_requests'
      order by ordinal_position;
    `);

    expect(rows.map((row) => row.column_name)).toEqual([
      'id',
      'user_id',
      'request_reference',
      'audit_schema_version',
      'preparation_schema_version',
      'format',
      'surface_ids',
      'request_fingerprint',
      'idempotency_key_hash',
      'identity_reverified_at',
      'created_at',
    ]);
    const serialized = JSON.stringify(rows);
    for (const forbidden of [
      'password',
      'raw_key',
      'authorization',
      'projection_payload',
      'archive',
      'provider_payload',
      'download_token',
      'bearer',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('enforces schema versions, format, surfaces, hashes, and reverification chronology in PostgreSQL', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await insertUser('constraint-owner');
    const insertInvalid = async (overrides: {
      auditSchemaVersion?: number;
      preparationSchemaVersion?: number;
      format?: string;
      surfaceIds?: string;
      fingerprint?: string;
      keyHash?: string | null;
      reverifiedAt?: string;
      createdAt?: string;
    }) =>
      pool.query(
        `insert into data_access_export_requests
          (user_id, request_reference, audit_schema_version,
           preparation_schema_version, format, surface_ids,
           request_fingerprint, idempotency_key_hash,
           identity_reverified_at, created_at)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10);`,
        [
          userId,
          `invalid-${randomUUID()}`,
          overrides.auditSchemaVersion ?? 1,
          overrides.preparationSchemaVersion ?? 1,
          overrides.format ?? 'json_v1',
          overrides.surfaceIds ?? '["profile_and_account_metadata"]',
          overrides.fingerprint ?? 'a'.repeat(64),
          overrides.keyHash === undefined ? null : overrides.keyHash,
          overrides.reverifiedAt ?? '2026-08-08T09:45:00.000Z',
          overrides.createdAt ?? '2026-08-08T09:45:01.000Z',
        ],
      );

    for (const overrides of [
      { auditSchemaVersion: 2 },
      { preparationSchemaVersion: 2 },
      { format: 'zip_v1' },
      { surfaceIds: '["managed_media_binary"]' },
      { fingerprint: 'not-a-sha256' },
      { keyHash: 'not-a-sha256' },
      {
        reverifiedAt: '2026-08-08T09:45:02.000Z',
        createdAt: '2026-08-08T09:45:01.000Z',
      },
    ]) {
      await expect(insertInvalid(overrides)).rejects.toMatchObject({
        code: '23514',
      });
    }
  });
});
