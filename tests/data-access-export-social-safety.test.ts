import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS } from '../src/repositories/data-access-export-social-records.js';
import { DataAccessExportSocialOwnedContentRepository } from '../src/repositories/data-access-export-social-repository.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_social_safety_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export Social owned-content bounds', () => {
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
    return new DataAccessExportSocialOwnedContentRepository(database.db);
  };

  it('fails closed above the active authored-post bound', async () => {
    if (!database || !pool)
      throw new Error('Test database was not initialized');
    const ownerId = randomUUID();
    await database.db.insert(users).values({
      id: ownerId,
      email: 'social-bound-owner@example.com',
      passwordHash: `hash-${randomUUID()}`,
    });
    const count = DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS + 1;

    await pool.query(
      `insert into social_workout_posts (
         id,
         user_id,
         source_workout_revision,
         snapshot_version,
         snapshot,
         caption,
         idempotency_key,
         created_at
       )
       select
         ('91000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         1,
         1,
         '{"schemaVersion":1,"title":"Bounded post"}'::jsonb,
         'Bounded post',
         'social-bound-' || g,
         timestamptz '2026-08-01T00:00:00.000Z' + (g || ' seconds')::interval
       from generate_series(1, $2::integer) as g;`,
      [ownerId, count],
    );

    await expect(repository().loadForUser(ownerId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: {
        maxAuthoredPosts: DATA_ACCESS_EXPORT_MAX_SOCIAL_POSTS,
      },
    });
  });
});
