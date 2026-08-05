import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import {
  DATA_ACCESS_EXPORT_MAX_COACH_RUNS,
  DATA_ACCESS_EXPORT_MAX_COACH_STAGES,
  DataAccessExportCoachRepository,
} from '../src/repositories/data-access-export-coach-repository.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_coach_bounds_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export Coach bounds', () => {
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
    await pool?.query(
      'truncate coach_agent_runs, coach_runs, users restart identity cascade;',
    );
  });

  afterAll(async () => {
    await database?.pool.end();
    await pool?.end();
    await adminPool?.end();
  });

  const createOwner = async (): Promise<string> => {
    if (!database) throw new Error('Test database was not initialized');
    const id = randomUUID();
    await database.db.insert(users).values({
      id,
      email: `${id}@example.com`,
      passwordHash: 'hash',
    });
    return id;
  };

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportCoachRepository(database.db);
  };

  it('fails closed above the Coach run bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await createOwner();
    await pool.query(
      `insert into coach_runs (
         id, user_id, domain, request_type, status,
         request_data, policy_versions, requested_at
       )
       select
         ('70000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         'strength',
         'session_review',
         'queued',
         '{}'::jsonb,
         '{}'::jsonb,
         timestamptz '2026-08-01 00:00:00+00' + g * interval '1 second'
       from generate_series(1, $2::integer) as g;`,
      [userId, DATA_ACCESS_EXPORT_MAX_COACH_RUNS + 1],
    );
    await expect(repository().loadForUser(userId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: { maxCoachRuns: DATA_ACCESS_EXPORT_MAX_COACH_RUNS },
    });
  });

  it('fails closed above the Coach stage bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await createOwner();
    const runId = randomUUID();
    await pool.query(
      `insert into coach_runs (
         id, user_id, domain, request_type, status,
         request_data, policy_versions, requested_at
       ) values ($1::uuid, $2::uuid, 'combined', 'combined_review', 'queued', '{}'::jsonb, '{}'::jsonb, now());`,
      [runId, userId],
    );
    await pool.query(
      `insert into coach_agent_runs (
         id, coach_run_id, user_id, sequence, agent_name,
         status, input_snapshot
       )
       select
         ('80000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         $2::uuid,
         g,
         'stage-' || g,
         'queued',
         '{}'::jsonb
       from generate_series(1, $3::integer) as g;`,
      [userId === runId ? runId : runId, userId, DATA_ACCESS_EXPORT_MAX_COACH_STAGES + 1],
    );
    await expect(repository().loadForUser(userId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details: { maxCoachStages: DATA_ACCESS_EXPORT_MAX_COACH_STAGES },
    });
  });
});
