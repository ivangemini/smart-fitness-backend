import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import {
  DATA_ACCESS_EXPORT_MAX_PROFILE_DEVICES,
  DataAccessExportProfileRepository,
} from '../src/repositories/data-access-export-profile-repository.js';
import { devices } from '../src/schema/devices.js';
import { fitnessProfiles } from '../src/schema/fitness/fitness-profiles.js';
import { users } from '../src/schema/users.js';
import { projectDataAccessExportProfile } from '../src/privacy/data-access-export-profile-projection.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_profile_projection_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

type TestUser = {
  id: string;
  passwordHash: string;
};

runTests('data access export profile projection', () => {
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
      'truncate fitness_profiles, devices, sessions, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    await database?.pool.end();
    await pool?.end();
    await adminPool?.end();
  });

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportProfileRepository(database.db);
  };

  const insertUser = async (input: {
    email: string;
    displayName: string;
    avatarUrl?: string | null;
    createdAt?: Date;
    deletedAt?: Date | null;
  }): Promise<TestUser> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    const passwordHash = `password-hash-${randomUUID()}`;
    const createdAt = input.createdAt ?? new Date('2026-08-01T10:00:00.000Z');
    await database.db.insert(users).values({
      id,
      email: input.email,
      passwordHash,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl ?? null,
      createdAt,
      updatedAt: new Date(createdAt.getTime() + 60_000),
      deletedAt: input.deletedAt ?? null,
    });
    return { id, passwordHash };
  };

  const insertDevice = async (input: {
    userId: string;
    deviceName: string;
    platform: string;
    appVersion: string;
    createdAt: Date;
    deletedAt?: Date | null;
    lastSeenAt?: Date;
  }): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(devices).values({
      id,
      userId: input.userId,
      deviceName: input.deviceName,
      platform: input.platform,
      appVersion: input.appVersion,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
      deletedAt: input.deletedAt ?? null,
      lastSeenAt: input.lastSeenAt ?? input.createdAt,
    });
    return id;
  };

  const insertFitnessProfile = async (input: {
    userId: string;
    deletedAt?: Date | null;
  }): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(fitnessProfiles).values({
      id,
      userId: input.userId,
      dateOfBirth: new Date('2000-01-02T00:00:00.000Z'),
      calculationSex: 'male',
      heightCm: 175,
      goal: 'maintain',
      activityLevel: 'active',
      trainingExperience: 'intermediate',
      trainingDaysPerWeek: 4,
      targetWeightKg: 72.5,
      targetWeeklyWeightChangeKg: 0.1,
      deletedAt: input.deletedAt ?? null,
    });
    return id;
  };

  const waitForBlockedDeviceRead = async (): Promise<void> => {
    if (!pool) throw new Error('Test pool was not initialized');
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await pool.query<{ blocked: boolean }>(
        `select exists (
           select 1
           from pg_stat_activity
           where datname = $1
             and pid <> pg_backend_pid()
             and wait_event_type = 'Lock'
             and query ilike '%devices%'
         ) as blocked;`,
        [databaseName],
      );
      if (rows[0]?.blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('Export repository did not reach the blocked device read');
  };

  const releaseLock = async (client: PoolClient | null): Promise<void> => {
    if (!client) return;
    try {
      await client.query('rollback;');
    } finally {
      client.release();
    }
  };

  it('returns only allowlisted owner data in deterministic order', async () => {
    const owner = await insertUser({
      email: 'owner@example.com',
      displayName: 'Owner',
      avatarUrl: 'https://example.com/owner.png',
    });
    const other = await insertUser({
      email: 'other@example.com',
      displayName: 'Other',
    });

    const firstDeviceId = await insertDevice({
      userId: owner.id,
      deviceName: 'Alpha iPhone',
      platform: 'ios',
      appVersion: '1.0.0',
      createdAt: new Date('2026-08-01T11:00:00.000Z'),
      lastSeenAt: new Date('2026-08-05T11:00:00.000Z'),
    });
    const secondDeviceId = await insertDevice({
      userId: owner.id,
      deviceName: 'Beta iPad',
      platform: 'ios',
      appVersion: '1.1.0',
      createdAt: new Date('2026-08-02T11:00:00.000Z'),
    });
    await insertDevice({
      userId: owner.id,
      deviceName: 'Revoked phone',
      platform: 'ios',
      appVersion: '0.9.0',
      createdAt: new Date('2026-07-01T11:00:00.000Z'),
      deletedAt: new Date('2026-07-02T11:00:00.000Z'),
    });
    await insertDevice({
      userId: other.id,
      deviceName: 'Other private device',
      platform: 'android',
      appVersion: '9.9.9',
      createdAt: new Date('2026-07-01T11:00:00.000Z'),
    });
    const fitnessProfileId = await insertFitnessProfile({ userId: owner.id });
    await insertFitnessProfile({ userId: other.id });

    const records = await repository().loadForUser(owner.id);
    expect(records).not.toBeNull();
    if (!records) return;

    const projection = projectDataAccessExportProfile(records);
    expect(projection).toEqual({
      schemaVersion: 1,
      surfaceId: 'profile_and_account_metadata',
      account: {
        email: 'owner@example.com',
        displayName: 'Owner',
        avatarUrl: 'https://example.com/owner.png',
        createdAt: '2026-08-01T10:00:00.000Z',
        updatedAt: '2026-08-01T10:01:00.000Z',
      },
      devices: [
        {
          deviceName: 'Alpha iPhone',
          platform: 'ios',
          appVersion: '1.0.0',
          registeredAt: '2026-08-01T11:00:00.000Z',
        },
        {
          deviceName: 'Beta iPad',
          platform: 'ios',
          appVersion: '1.1.0',
          registeredAt: '2026-08-02T11:00:00.000Z',
        },
      ],
      fitnessProfile: {
        dateOfBirth: '2000-01-02',
        calculationSex: 'male',
        heightCm: 175,
        goal: 'maintain',
        activityLevel: 'active',
        trainingExperience: 'intermediate',
        trainingDaysPerWeek: 4,
        targetWeightKg: 72.5,
        targetWeeklyWeightChangeKg: 0.1,
      },
    });

    const serialized = JSON.stringify(projection);
    for (const forbidden of [
      owner.id,
      other.id,
      owner.passwordHash,
      other.passwordHash,
      firstDeviceId,
      secondDeviceId,
      fitnessProfileId,
      'Other private device',
      'lastSeenAt',
      'passwordHash',
      'revision',
      'userId',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('returns null for a missing or deleted account and excludes deleted profile data', async () => {
    expect(await repository().loadForUser(randomUUID())).toBeNull();

    const deleted = await insertUser({
      email: 'deleted@example.com',
      displayName: 'Deleted',
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    expect(await repository().loadForUser(deleted.id)).toBeNull();

    const owner = await insertUser({
      email: 'active@example.com',
      displayName: 'Active',
    });
    await insertFitnessProfile({
      userId: owner.id,
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    const records = await repository().loadForUser(owner.id);
    expect(records?.fitnessProfile).toBeNull();
  });

  it('fails closed instead of silently truncating an oversized device set', async () => {
    const owner = await insertUser({
      email: 'bounded@example.com',
      displayName: 'Bounded',
    });
    for (
      let index = 0;
      index <= DATA_ACCESS_EXPORT_MAX_PROFILE_DEVICES;
      index += 1
    ) {
      await insertDevice({
        userId: owner.id,
        deviceName: `Device ${index.toString().padStart(2, '0')}`,
        platform: 'ios',
        appVersion: '1.0.0',
        createdAt: new Date(1_780_000_000_000 + index * 1000),
      });
    }

    await expect(repository().loadForUser(owner.id)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      code: 'REPOSITORY_VALIDATION_ERROR',
      details: { maxDevices: DATA_ACCESS_EXPORT_MAX_PROFILE_DEVICES },
    });
  });

  it('uses one repeatable-read snapshot across account, devices and profile', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const owner = await insertUser({
      email: 'snapshot@example.com',
      displayName: 'Snapshot',
    });
    await insertDevice({
      userId: owner.id,
      deviceName: 'Snapshot device',
      platform: 'ios',
      appVersion: '1.0.0',
      createdAt: new Date('2026-08-01T11:00:00.000Z'),
    });

    let blocker: PoolClient | null = await pool.connect();
    await blocker.query('begin;');
    await blocker.query('lock table devices in access exclusive mode;');

    try {
      const firstRead = repository().loadForUser(owner.id);
      await waitForBlockedDeviceRead();
      await insertFitnessProfile({ userId: owner.id });
      await blocker.query('commit;');
      blocker.release();
      blocker = null;

      const firstRecords = await firstRead;
      expect(firstRecords?.fitnessProfile).toBeNull();

      const secondRecords = await repository().loadForUser(owner.id);
      expect(secondRecords?.fitnessProfile?.goal).toBe('maintain');
    } finally {
      await releaseLock(blocker);
    }
  });
});
