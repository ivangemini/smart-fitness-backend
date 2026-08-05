import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportHealth } from '../src/privacy/data-access-export-health-projection.js';
import {
  DATA_ACCESS_EXPORT_MAX_LIMITATION_RECORDS,
  DATA_ACCESS_EXPORT_MAX_RECOVERY_CHECK_INS,
  DataAccessExportHealthRepository,
} from '../src/repositories/data-access-export-health-repository.js';
import { recoveryCheckIns } from '../src/schema/fitness/recovery-check-ins.js';
import { userLimitations } from '../src/schema/fitness/user-limitations.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_health_projection_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export health projection', () => {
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
    if (!rows[0]?.exists)
      await adminPool.query(`create database ${databaseName};`);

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
    await pool?.query(
      'truncate recovery_check_ins, user_limitations, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    await database?.pool.end();
    await pool?.end();
    await adminPool?.end();
  });

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportHealthRepository(database.db);
  };

  const insertUser = async (input: {
    email: string;
    deletedAt?: Date | null;
  }): Promise<{ id: string; passwordHash: string }> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    const passwordHash = `password-hash-${randomUUID()}`;
    await database.db.insert(users).values({
      id,
      email: input.email,
      passwordHash,
      displayName: input.email,
      deletedAt: input.deletedAt ?? null,
    });
    return { id, passwordHash };
  };

  const insertLimitation = async (input: {
    userId: string;
    createdAt: Date;
    bodyRegion?: string;
    notes?: string | null;
    deletedAt?: Date | null;
  }): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(userLimitations).values({
      id,
      userId: input.userId,
      kind: 'pain',
      bodyRegion: input.bodyRegion ?? 'lower_back',
      side: 'midline',
      severity: 'moderate',
      status: 'active',
      trainingImpact: 'reduce_load',
      movementPatterns: ['hinge', 'squat'],
      onsetDate: new Date('2026-07-01T00:00:00.000Z'),
      resolvedDate: null,
      notes: input.notes ?? null,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
      deletedAt: input.deletedAt ?? null,
    });
    return id;
  };

  const insertRecoveryCheckIn = async (input: {
    userId: string;
    recordedAt: Date;
    notes?: string | null;
    deletedAt?: Date | null;
  }): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(recoveryCheckIns).values({
      id,
      userId: input.userId,
      recordedAt: input.recordedAt,
      sleepDurationHours: 7.5,
      sleepQuality: 4,
      fatigue: 2,
      soreness: 3,
      stress: 2,
      painInterference: 1,
      readiness: 4,
      notes: input.notes ?? null,
      createdAt: input.recordedAt,
      updatedAt: input.recordedAt,
      deletedAt: input.deletedAt ?? null,
    });
    return id;
  };

  const waitForBlockedLimitationRead = async (): Promise<void> => {
    if (!pool) throw new Error('Test pool was not initialized');
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await pool.query<{ blocked: boolean }>(
        `select exists (
           select 1
           from pg_stat_activity
           where datname = $1
             and pid <> pg_backend_pid()
             and wait_event_type = 'Lock'
             and query ilike '%user_limitations%'
         ) as blocked;`,
        [databaseName],
      );
      if (rows[0]?.blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(
      'Export repository did not reach the blocked limitation read',
    );
  };

  const releaseLock = async (client: PoolClient | null): Promise<void> => {
    if (!client) return;
    try {
      await client.query('rollback;');
    } finally {
      client.release();
    }
  };

  it('returns only allowlisted owner records in deterministic order', async () => {
    const owner = await insertUser({ email: 'owner-health@example.com' });
    const other = await insertUser({ email: 'other-health@example.com' });

    const firstLimitationId = await insertLimitation({
      userId: owner.id,
      createdAt: new Date('2026-08-01T08:00:00.000Z'),
      notes: 'Avoid heavy loading',
    });
    await insertLimitation({
      userId: owner.id,
      createdAt: new Date('2026-07-01T08:00:00.000Z'),
      bodyRegion: 'shoulder',
      deletedAt: new Date('2026-07-02T08:00:00.000Z'),
    });
    await insertLimitation({
      userId: other.id,
      createdAt: new Date('2026-01-01T08:00:00.000Z'),
      notes: 'Other private limitation',
    });

    const checkInId = await insertRecoveryCheckIn({
      userId: owner.id,
      recordedAt: new Date('2026-08-02T07:00:00.000Z'),
      notes: 'Recovered well',
    });
    await insertRecoveryCheckIn({
      userId: owner.id,
      recordedAt: new Date('2026-07-01T07:00:00.000Z'),
      deletedAt: new Date('2026-07-02T07:00:00.000Z'),
    });
    await insertRecoveryCheckIn({
      userId: other.id,
      recordedAt: new Date('2026-01-01T07:00:00.000Z'),
      notes: 'Other private recovery',
    });

    const records = await repository().loadForUser(owner.id);
    expect(records).not.toBeNull();
    if (!records) return;

    const projection = projectDataAccessExportHealth(records);
    expect(projection).toEqual({
      schemaVersion: 1,
      surfaceId: 'limitations_recovery_and_safety_context',
      limitations: [
        {
          kind: 'pain',
          bodyRegion: 'lower_back',
          side: 'midline',
          severity: 'moderate',
          status: 'active',
          trainingImpact: 'reduce_load',
          movementPatterns: ['hinge', 'squat'],
          onsetDate: '2026-07-01',
          resolvedDate: null,
          notes: 'Avoid heavy loading',
          recordedAt: '2026-08-01T08:00:00.000Z',
        },
      ],
      recoveryCheckIns: [
        {
          recordedAt: '2026-08-02T07:00:00.000Z',
          sleepDurationHours: 7.5,
          sleepQuality: 4,
          fatigue: 2,
          soreness: 3,
          stress: 2,
          painInterference: 1,
          readiness: 4,
          notes: 'Recovered well',
          createdAt: '2026-08-02T07:00:00.000Z',
        },
      ],
    });

    const serialized = JSON.stringify(projection);
    for (const forbidden of [
      owner.id,
      other.id,
      owner.passwordHash,
      other.passwordHash,
      firstLimitationId,
      checkInId,
      'Other private limitation',
      'Other private recovery',
      'revision',
      'userId',
      'deviceId',
      'updatedBy',
      'deletedAt',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('returns null for a missing or deleted owner', async () => {
    expect(await repository().loadForUser(randomUUID())).toBeNull();

    const deleted = await insertUser({
      email: 'deleted-health@example.com',
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    await insertLimitation({
      userId: deleted.id,
      createdAt: new Date('2026-08-01T08:00:00.000Z'),
    });
    expect(await repository().loadForUser(deleted.id)).toBeNull();
  });

  it('fails closed above either record bound', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const limitationOwner = await insertUser({
      email: 'limitation-bound@example.com',
    });
    await database.db.insert(userLimitations).values(
      Array.from(
        { length: DATA_ACCESS_EXPORT_MAX_LIMITATION_RECORDS + 1 },
        (_, index) => ({
          userId: limitationOwner.id,
          kind: 'pain' as const,
          bodyRegion: `region_${index}`,
          side: 'not_applicable' as const,
          severity: 'mild' as const,
          status: 'active' as const,
          trainingImpact: 'monitor' as const,
          movementPatterns: [],
        }),
      ),
    );
    await expect(
      repository().loadForUser(limitationOwner.id),
    ).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      code: 'REPOSITORY_VALIDATION_ERROR',
      details: {
        maxLimitationRecords: DATA_ACCESS_EXPORT_MAX_LIMITATION_RECORDS,
      },
    });

    const recoveryOwner = await insertUser({
      email: 'recovery-bound@example.com',
    });
    await database.db.insert(recoveryCheckIns).values(
      Array.from(
        { length: DATA_ACCESS_EXPORT_MAX_RECOVERY_CHECK_INS + 1 },
        (_, index) => ({
          userId: recoveryOwner.id,
          recordedAt: new Date(1_780_100_000_000 + index * 1000),
        }),
      ),
    );
    await expect(
      repository().loadForUser(recoveryOwner.id),
    ).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      code: 'REPOSITORY_VALIDATION_ERROR',
      details: {
        maxRecoveryCheckIns: DATA_ACCESS_EXPORT_MAX_RECOVERY_CHECK_INS,
      },
    });
  });

  it('uses one repeatable-read snapshot across both health tables', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const owner = await insertUser({ email: 'snapshot-health@example.com' });

    let blocker: PoolClient | null = await pool.connect();
    await blocker.query('begin;');
    await blocker.query(
      'lock table user_limitations in access exclusive mode;',
    );

    try {
      const firstRead = repository().loadForUser(owner.id);
      await waitForBlockedLimitationRead();
      await insertRecoveryCheckIn({
        userId: owner.id,
        recordedAt: new Date('2026-08-05T10:00:00.000Z'),
      });
      await blocker.query('commit;');
      blocker.release();
      blocker = null;

      const firstRecords = await firstRead;
      expect(firstRecords?.recoveryCheckIns).toHaveLength(0);

      const secondRecords = await repository().loadForUser(owner.id);
      expect(secondRecords?.recoveryCheckIns).toHaveLength(1);
    } finally {
      await releaseLock(blocker);
    }
  });
});
