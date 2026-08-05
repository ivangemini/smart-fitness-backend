import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import {
  DATA_ACCESS_EXPORT_MAX_CUSTOM_EXERCISES,
  DATA_ACCESS_EXPORT_MAX_SESSION_EXERCISES,
  DATA_ACCESS_EXPORT_MAX_TRAINING_PROGRAMS,
  DATA_ACCESS_EXPORT_MAX_WORKOUT_SESSIONS,
  DATA_ACCESS_EXPORT_MAX_WORKOUT_SETS,
  DATA_ACCESS_EXPORT_MAX_WORKOUT_TEMPLATES,
  DataAccessExportWorkoutsRepository,
} from '../src/repositories/data-access-export-workouts-repository.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_workouts_bounds_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export workout bounds', () => {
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
      'truncate workout_sets, workout_session_exercises, workout_sessions, workout_templates, training_programs, custom_exercises, users restart identity cascade;',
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
    return new DataAccessExportWorkoutsRepository(database.db);
  };

  const expectBoundFailure = async (
    userId: string,
    details: Record<string, number>,
  ): Promise<void> => {
    await expect(repository().loadForUser(userId)).rejects.toMatchObject({
      name: ValidationRepositoryError.name,
      details,
    });
  };

  it('fails closed above the workout-template bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await createOwner();
    await pool.query(
      `insert into workout_templates (
         id, user_id, name, goal, difficulty, duration_weeks,
         cadence_per_week, template_data
       )
       select
         ('10000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         'Template ' || g,
         'custom',
         'custom',
         1,
         1,
         '{"schemaVersion":1,"duration":"30 min","exercises":[],"isCustom":true}'::jsonb
       from generate_series(1, $2::integer) as g;`,
      [userId, DATA_ACCESS_EXPORT_MAX_WORKOUT_TEMPLATES + 1],
    );
    await expectBoundFailure(userId, {
      maxWorkoutTemplates: DATA_ACCESS_EXPORT_MAX_WORKOUT_TEMPLATES,
    });
  });

  it('fails closed above the workout-session bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await createOwner();
    await pool.query(
      `insert into workout_sessions (id, user_id, started_at, status)
       select
         ('20000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         timestamptz '2026-08-01 00:00:00+00' + g * interval '1 minute',
         'completed'
       from generate_series(1, $2::integer) as g;`,
      [userId, DATA_ACCESS_EXPORT_MAX_WORKOUT_SESSIONS + 1],
    );
    await expectBoundFailure(userId, {
      maxWorkoutSessions: DATA_ACCESS_EXPORT_MAX_WORKOUT_SESSIONS,
    });
  });

  it('fails closed above the normalized exercise bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await createOwner();
    const sessionId = randomUUID();
    await pool.query(
      `insert into workout_sessions (id, user_id, started_at, status)
       values ($1::uuid, $2::uuid, now(), 'completed');`,
      [sessionId, userId],
    );
    await pool.query(
      `insert into workout_session_exercises (
         id, user_id, workout_session_id, exercise_id,
         exercise_name, exercise_order
       )
       select
         ('30000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         $2::uuid,
         'exercise:' || g,
         'Exercise ' || g,
         g - 1
       from generate_series(1, $3::integer) as g;`,
      [userId, sessionId, DATA_ACCESS_EXPORT_MAX_SESSION_EXERCISES + 1],
    );
    await expectBoundFailure(userId, {
      maxSessionExercises: DATA_ACCESS_EXPORT_MAX_SESSION_EXERCISES,
    });
  });

  it('fails closed above the workout-set bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await createOwner();
    const sessionId = randomUUID();
    const exerciseRowId = randomUUID();
    await pool.query(
      `insert into workout_sessions (id, user_id, started_at, status)
       values ($1::uuid, $2::uuid, now(), 'completed');`,
      [sessionId, userId],
    );
    await pool.query(
      `insert into workout_session_exercises (
         id, user_id, workout_session_id, exercise_id,
         exercise_name, exercise_order
       ) values ($1::uuid, $2::uuid, $3::uuid, 'exercise:1', 'Exercise', 0);`,
      [exerciseRowId, userId, sessionId],
    );
    await pool.query(
      `insert into workout_sets (
         id, user_id, workout_session_id, workout_session_exercise_id,
         exercise_id, exercise_name, set_order, weight, reps, completed
       )
       select
         ('40000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         $2::uuid,
         $3::uuid,
         'exercise:1',
         'Exercise',
         g - 1,
         10,
         10,
         true
       from generate_series(1, $4::integer) as g;`,
      [
        userId,
        sessionId,
        exerciseRowId,
        DATA_ACCESS_EXPORT_MAX_WORKOUT_SETS + 1,
      ],
    );
    await expectBoundFailure(userId, {
      maxWorkoutSets: DATA_ACCESS_EXPORT_MAX_WORKOUT_SETS,
    });
  });

  it('fails closed above the training-program bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await createOwner();
    await pool.query(
      `insert into training_programs (
         id, user_id, name, goal, difficulty, duration_weeks, program_data
       )
       select
         ('50000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         'Program ' || g,
         'hypertrophy',
         'intermediate',
         8,
         '{"schemaVersion":1,"days":[],"isCustom":true,"cadencePerWeek":4}'::jsonb
       from generate_series(1, $2::integer) as g;`,
      [userId, DATA_ACCESS_EXPORT_MAX_TRAINING_PROGRAMS + 1],
    );
    await expectBoundFailure(userId, {
      maxTrainingPrograms: DATA_ACCESS_EXPORT_MAX_TRAINING_PROGRAMS,
    });
  });

  it('fails closed above the custom-exercise bound', async () => {
    if (!pool) throw new Error('Test pool was not initialized');
    const userId = await createOwner();
    await pool.query(
      `insert into custom_exercises (
         id, user_id, name, is_custom, exercise_data
       )
       select
         ('60000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
         $1::uuid,
         'Custom Exercise ' || g,
         true,
         '{"schemaVersion":1,"aliases":[],"primaryMuscles":[],"secondaryMuscles":[],"equipment":[],"movementPattern":[],"difficulty":"beginner","exerciseType":"compound","unilateral":false,"tags":[],"instructions":[],"tips":[],"commonMistakes":[],"source":"user","favorite":false}'::jsonb
       from generate_series(1, $2::integer) as g;`,
      [userId, DATA_ACCESS_EXPORT_MAX_CUSTOM_EXERCISES + 1],
    );
    await expectBoundFailure(userId, {
      maxCustomExercises: DATA_ACCESS_EXPORT_MAX_CUSTOM_EXERCISES,
    });
  });
});
