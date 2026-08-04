import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { accountDeletionReceipts } from '../src/schema/account-deletion-receipts.js';
import { createAccountDeletionReceiptPurgeService } from '../src/services/auth/index.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_receipt_purge_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('account deletion receipt purge against PostgreSQL', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  let database: ReturnType<typeof createDatabase> | null = null;

  beforeAll(async () => {
    if (!adminPool || !databaseUrl) return;
    await adminPool.query(`create database "${databaseName}";`);
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
      stdio: 'inherit',
    });
    database = createDatabase(databaseUrl.toString());
  }, 120_000);

  beforeEach(async () => {
    await database?.pool.query('truncate account_deletion_receipts;');
  });

  afterAll(async () => {
    await database?.pool.end();
    await adminPool?.end();
  });

  it('purges only expired rows in deterministic bounded batches', async () => {
    const now = new Date('2026-09-04T12:00:00.000Z');
    const oldestCompleted = randomUUID();
    const blocked = randomUUID();
    const boundaryPending = randomUUID();
    const unexpired = randomUUID();

    await database!.db.insert(accountDeletionReceipts).values([
      {
        requestId: oldestCompleted,
        ownerUserId: null,
        statusSecretHash: 'a'.repeat(64),
        status: 'completed',
        blockerCode: null,
        createdAt: new Date('2026-08-01T12:00:00.000Z'),
        updatedAt: new Date('2026-08-01T12:00:00.000Z'),
        expiresAt: new Date('2026-08-31T12:00:00.000Z'),
        completedAt: new Date('2026-08-01T12:00:01.000Z'),
      },
      {
        requestId: blocked,
        ownerUserId: randomUUID(),
        statusSecretHash: 'b'.repeat(64),
        status: 'blocked',
        blockerCode: 'legal_hold_active',
        createdAt: new Date('2026-08-02T12:00:00.000Z'),
        updatedAt: new Date('2026-08-02T12:00:00.000Z'),
        expiresAt: new Date('2026-09-01T12:00:00.000Z'),
        completedAt: null,
      },
      {
        requestId: boundaryPending,
        ownerUserId: randomUUID(),
        statusSecretHash: 'c'.repeat(64),
        status: 'pending',
        blockerCode: null,
        createdAt: new Date('2026-08-05T12:00:00.000Z'),
        updatedAt: new Date('2026-08-05T12:00:00.000Z'),
        expiresAt: now,
        completedAt: null,
      },
      {
        requestId: unexpired,
        ownerUserId: randomUUID(),
        statusSecretHash: 'd'.repeat(64),
        status: 'pending',
        blockerCode: null,
        createdAt: new Date('2026-08-05T12:00:00.001Z'),
        updatedAt: new Date('2026-08-05T12:00:00.001Z'),
        expiresAt: new Date(now.getTime() + 1),
        completedAt: null,
      },
    ]);

    const service = createAccountDeletionReceiptPurgeService(database!.db, {
      now: () => now,
    });

    await expect(service.purgeExpired(2)).resolves.toBe(2);
    const afterFirstBatch = await database!.pool.query<{ request_id: string }>(
      'select request_id from account_deletion_receipts order by expires_at, request_id;',
    );
    expect(afterFirstBatch.rows.map(({ request_id }) => request_id)).toEqual([
      boundaryPending,
      unexpired,
    ]);

    await expect(service.purgeExpired(2)).resolves.toBe(1);
    await expect(service.purgeExpired(2)).resolves.toBe(0);
    const remaining = await database!.pool.query<{ request_id: string }>(
      'select request_id from account_deletion_receipts;',
    );
    expect(remaining.rows).toEqual([{ request_id: unexpired }]);
  });

  it('rejects unbounded purge limits before querying PostgreSQL', async () => {
    const service = createAccountDeletionReceiptPurgeService(database!.db);

    await expect(service.purgeExpired(0)).rejects.toThrow('limit is invalid');
    await expect(service.purgeExpired(101)).rejects.toThrow('limit is invalid');
  });
});
