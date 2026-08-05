import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import {
  DATA_ACCESS_EXPORT_MAX_BODY_MEASUREMENT_RECORDS,
  DATA_ACCESS_EXPORT_MAX_WEIGHT_RECORDS,
  DataAccessExportProgressRepository,
} from '../src/repositories/data-access-export-progress-repository.js';
import { bodyMeasurements } from '../src/schema/fitness/body-measurements.js';
import { weightHistory } from '../src/schema/fitness/weight-history.js';
import { users } from '../src/schema/users.js';
import { projectDataAccessExportProgress } from '../src/privacy/data-access-export-progress-projection.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_progress_projection_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export progress projection', () => {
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
      'truncate body_measurements, weight_history, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    await database?.pool.end();
    await pool?.end();
    await adminPool?.end();
  });

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportProgressRepository(database.db);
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

  const insertWeight = async (input: {
    userId: string;
    measuredAt: Date;
    value: number;
    unit?: string;
    source?: string | null;
    notes?: string | null;
    createdAt?: Date;
    deletedAt?: Date | null;
  }): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(weightHistory).values({
      id,
      userId: input.userId,
      measuredAt: input.measuredAt,
      value: input.value,
      unit: input.unit ?? 'kg',
      source: input.source ?? null,
      notes: input.notes ?? null,
      createdAt: input.createdAt ?? input.measuredAt,
      updatedAt: input.createdAt ?? input.measuredAt,
      deletedAt: input.deletedAt ?? null,
    });
    return id;
  };

  const insertMeasurement = async (input: {
    userId: string;
    measuredAt: Date;
    measurementType: string;
    bodyPart?: string | null;
    value: number;
    unit?: string;
    notes?: string | null;
    createdAt?: Date;
    deletedAt?: Date | null;
  }): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(bodyMeasurements).values({
      id,
      userId: input.userId,
      measuredAt: input.measuredAt,
      measurementType: input.measurementType,
      bodyPart: input.bodyPart ?? null,
      value: input.value,
      unit: input.unit ?? 'cm',
      notes: input.notes ?? null,
      createdAt: input.createdAt ?? input.measuredAt,
      updatedAt: input.createdAt ?? input.measuredAt,
      deletedAt: input.deletedAt ?? null,
    });
    return id;
  };

  const waitForBlockedWeightRead = async (): Promise<void> => {
    if (!pool) throw new Error('Test pool was not initialized');
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await pool.query<{ blocked: boolean }>(
        `select exists (
           select 1
           from pg_stat_activity
           where datname = $1
             and pid <> pg_backend_pid()
             and wait_event_type = 'Lock'
             and query ilike '%weight_history%'
         ) as blocked;`,
        [databaseName],
      );
      if (rows[0]?.blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('Export repository did not reach the blocked weight read');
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
    const owner = await insertUser({ email: 'owner-progress@example.com' });
    const other = await insertUser({ email: 'other-progress@example.com' });

    const firstWeightId = await insertWeight({
      userId: owner.id,
      measuredAt: new Date('2026-08-01T08:00:00.000Z'),
      value: 70.25,
      source: 'manual',
      notes: 'Morning',
      createdAt: new Date('2026-08-01T08:01:00.000Z'),
    });
    const secondWeightId = await insertWeight({
      userId: owner.id,
      measuredAt: new Date('2026-08-02T08:00:00.000Z'),
      value: 70.1,
      source: 'scale',
      createdAt: new Date('2026-08-02T08:01:00.000Z'),
    });
    await insertWeight({
      userId: owner.id,
      measuredAt: new Date('2026-07-01T08:00:00.000Z'),
      value: 71,
      deletedAt: new Date('2026-07-02T08:00:00.000Z'),
    });
    await insertWeight({
      userId: other.id,
      measuredAt: new Date('2026-01-01T08:00:00.000Z'),
      value: 99,
      notes: 'Other private weight',
    });

    const measurementId = await insertMeasurement({
      userId: owner.id,
      measuredAt: new Date('2026-08-01T09:00:00.000Z'),
      measurementType: 'circumference',
      bodyPart: 'waist',
      value: 74.5,
      notes: 'Relaxed',
      createdAt: new Date('2026-08-01T09:01:00.000Z'),
    });
    await insertMeasurement({
      userId: owner.id,
      measuredAt: new Date('2026-07-01T09:00:00.000Z'),
      measurementType: 'circumference',
      bodyPart: 'chest',
      value: 100,
      deletedAt: new Date('2026-07-02T09:00:00.000Z'),
    });
    await insertMeasurement({
      userId: other.id,
      measuredAt: new Date('2026-01-01T09:00:00.000Z'),
      measurementType: 'circumference',
      bodyPart: 'waist',
      value: 120,
      notes: 'Other private measurement',
    });

    const records = await repository().loadForUser(owner.id);
    expect(records).not.toBeNull();
    if (!records) return;

    const projection = projectDataAccessExportProgress(records);
    expect(projection).toEqual({
      schemaVersion: 1,
      surfaceId: 'progress_measurements_and_weight',
      weightHistory: [
        {
          measuredAt: '2026-08-01T08:00:00.000Z',
          value: 70.25,
          unit: 'kg',
          source: 'manual',
          notes: 'Morning',
          recordedAt: '2026-08-01T08:01:00.000Z',
        },
        {
          measuredAt: '2026-08-02T08:00:00.000Z',
          value: 70.1,
          unit: 'kg',
          source: 'scale',
          notes: null,
          recordedAt: '2026-08-02T08:01:00.000Z',
        },
      ],
      bodyMeasurements: [
        {
          measuredAt: '2026-08-01T09:00:00.000Z',
          measurementType: 'circumference',
          bodyPart: 'waist',
          value: 74.5,
          unit: 'cm',
          notes: 'Relaxed',
          recordedAt: '2026-08-01T09:01:00.000Z',
        },
      ],
    });

    const serialized = JSON.stringify(projection);
    for (const forbidden of [
      owner.id,
      other.id,
      owner.passwordHash,
      other.passwordHash,
      firstWeightId,
      secondWeightId,
      measurementId,
      'Other private weight',
      'Other private measurement',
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
      email: 'deleted-progress@example.com',
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    await insertWeight({
      userId: deleted.id,
      measuredAt: new Date('2026-08-01T08:00:00.000Z'),
      value: 70,
    });
    expect(await repository().loadForUser(deleted.id)).toBeNull();
  });

  it('fails closed above either record bound', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const weightOwner = await insertUser({ email: 'weight-bound@example.com' });
    await database.db.insert(weightHistory).values(
      Array.from(
        { length: DATA_ACCESS_EXPORT_MAX_WEIGHT_RECORDS + 1 },
        (_, index) => ({
          userId: weightOwner.id,
          measuredAt: new Date(1_780_000_000_000 + index * 1000),
          value: 70 + index / 1000,
          unit: 'kg',
        }),
      ),
    );
    await expect(
      repository().loadForUser(weightOwner.id),
    ).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      code: 'REPOSITORY_VALIDATION_ERROR',
      details: { maxWeightRecords: DATA_ACCESS_EXPORT_MAX_WEIGHT_RECORDS },
    });

    const measurementOwner = await insertUser({
      email: 'measurement-bound@example.com',
    });
    await database.db.insert(bodyMeasurements).values(
      Array.from(
        { length: DATA_ACCESS_EXPORT_MAX_BODY_MEASUREMENT_RECORDS + 1 },
        (_, index) => ({
          userId: measurementOwner.id,
          measuredAt: new Date(1_780_100_000_000 + index * 1000),
          measurementType: 'circumference',
          bodyPart: 'waist',
          value: 70 + index / 1000,
          unit: 'cm',
        }),
      ),
    );
    await expect(
      repository().loadForUser(measurementOwner.id),
    ).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      code: 'REPOSITORY_VALIDATION_ERROR',
      details: {
        maxBodyMeasurementRecords:
          DATA_ACCESS_EXPORT_MAX_BODY_MEASUREMENT_RECORDS,
      },
    });
  });

  it('uses one repeatable-read snapshot across both progress tables', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const owner = await insertUser({ email: 'snapshot-progress@example.com' });

    let blocker: PoolClient | null = await pool.connect();
    await blocker.query('begin;');
    await blocker.query('lock table weight_history in access exclusive mode;');

    try {
      const firstRead = repository().loadForUser(owner.id);
      await waitForBlockedWeightRead();
      await insertMeasurement({
        userId: owner.id,
        measuredAt: new Date('2026-08-05T10:00:00.000Z'),
        measurementType: 'circumference',
        bodyPart: 'waist',
        value: 75,
      });
      await blocker.query('commit;');
      blocker.release();
      blocker = null;

      const firstRecords = await firstRead;
      expect(firstRecords?.bodyMeasurements).toHaveLength(0);

      const secondRecords = await repository().loadForUser(owner.id);
      expect(secondRecords?.bodyMeasurements).toHaveLength(1);
    } finally {
      await releaseLock(blocker);
    }
  });
});
