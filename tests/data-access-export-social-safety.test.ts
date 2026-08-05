import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportSocial } from '../src/privacy/data-access-export-social-projection.js';
import { DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS } from '../src/repositories/data-access-export-social-records.js';
import { DataAccessExportSocialRepository } from '../src/repositories/data-access-export-social-repository.js';
import { socialFollows } from '../src/schema/social-graph.js';
import { socialProfiles } from '../src/schema/social-profiles.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_social_safety_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export Social safety', () => {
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
    return new DataAccessExportSocialRepository(database.db);
  };

  const insertUserWithProfile = async (input: {
    username: string;
    deletedAt?: Date | null;
  }): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(users).values({
      id,
      email: `${input.username}@example.com`,
      passwordHash: `hash-${randomUUID()}`,
      displayName: input.username,
      deletedAt: input.deletedAt ?? null,
    });
    await database.db.insert(socialProfiles).values({
      userId: id,
      username: input.username,
      displayName: `${input.username} Display`,
      bio: `${input.username} private bio`,
      avatarUrl: `https://example.com/${input.username}.png`,
      visibility: 'private',
    });
    return id;
  };

  it('fails closed above the following relationship bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const ownerId = await insertUserWithProfile({ username: 'bound_owner' });
    const count = DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS + 1;

    await pool.query(
      `insert into users (id, email, password_hash)
       select
         ('90000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         'social-bound-' || g || '@example.com',
         'hash'
       from generate_series(1, $1::integer) as g;`,
      [count],
    );
    await pool.query(
      `insert into social_follows (follower_user_id, followed_user_id)
       select
         $1::uuid,
         ('90000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid
       from generate_series(1, $2::integer) as g;`,
      [ownerId, count],
    );

    await expect(repository().loadForUser(ownerId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: {
        maxFollowing: DATA_ACCESS_EXPORT_MAX_SOCIAL_RELATIONSHIPS,
      },
    });
  });

  it('does not expose a soft-deleted counterparty profile', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const ownerId = await insertUserWithProfile({ username: 'active_owner' });
    const deletedCounterpartyId = await insertUserWithProfile({
      username: 'deleted_counterparty',
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    await database.db.insert(socialFollows).values({
      followerUserId: ownerId,
      followedUserId: deletedCounterpartyId,
    });

    const records = await repository().loadForUser(ownerId);
    expect(records).not.toBeNull();
    if (!records) return;

    const projection = projectDataAccessExportSocial(records);
    expect(projection.following).toHaveLength(1);
    expect(projection.following[0]?.counterparty).toBeNull();
    expect(JSON.stringify(projection)).not.toContain('deleted_counterparty');
  });
});
