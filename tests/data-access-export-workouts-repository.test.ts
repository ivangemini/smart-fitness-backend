import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportWorkouts } from '../src/privacy/data-access-export-workouts-projection.js';
import { DataAccessExportWorkoutsRepository } from '../src/repositories/data-access-export-workouts-repository.js';
import { customExercises } from '../src/schema/fitness/custom-exercises.js';
import { trainingPrograms } from '../src/schema/fitness/training-programs.js';
import { workoutSessionExercises } from '../src/schema/fitness/workout-session-exercises.js';
import { workoutSessions } from '../src/schema/fitness/workout-sessions.js';
import { workoutSets } from '../src/schema/fitness/workout-sets.js';
import { workoutTemplates } from '../src/schema/fitness/workout-templates.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_workouts_repository_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export workouts repository', () => {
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

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportWorkoutsRepository(database.db);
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

  const insertOwnerWorkouts = async (userId: string) => {
    if (!database) throw new Error('Test database was not initialized');
    const templateId = randomUUID();
    const templateExerciseId = `exercise:${randomUUID()}`;
    const sourceSetId = randomUUID();
    const coachRunId = randomUUID();
    const sourceSessionId = randomUUID();
    const sessionId = randomUUID();
    const sessionExerciseRowId = randomUUID();
    const setId = randomUUID();
    const programId = randomUUID();
    const programDayId = randomUUID();
    const customExerciseId = randomUUID();

    await database.db.insert(workoutTemplates).values({
      id: templateId,
      userId,
      name: 'Upper Day',
      description: 'Primary session',
      goal: 'hypertrophy',
      difficulty: 'intermediate',
      durationWeeks: 1,
      cadencePerWeek: 1,
      templateData: {
        schemaVersion: 1,
        duration: '45 min',
        exercises: [
          {
            id: templateExerciseId,
            name: 'Bench Press',
            muscleGroup: 'chest',
            isCustom: false,
            createdAt: '2026-08-01T08:00:00.000Z',
          },
        ],
        prescription: [
          {
            sourceSetId,
            exerciseId: templateExerciseId,
            exerciseName: 'Bench Press',
            weight: 80,
            reps: 8,
            targetRpe: 8,
            adjustment: 'increase',
            rationaleCode: 'internal-code',
          },
        ],
        coachMetadata: {
          schemaVersion: 1,
          runId: coachRunId,
          sourceSessionId,
          strategy: 'progress',
          confirmedAt: '2026-08-01T09:00:00.000Z',
        },
        isCustom: true,
      },
      createdAt: new Date('2026-08-01T07:00:00.000Z'),
      updatedAt: new Date('2026-08-01T09:00:00.000Z'),
    });

    await database.db.insert(workoutSessions).values({
      id: sessionId,
      userId,
      workoutTemplateId: templateId,
      startedAt: new Date('2026-08-02T10:00:00.000Z'),
      endedAt: new Date('2026-08-02T11:00:00.000Z'),
      durationMinutes: 60,
      status: 'completed',
      notes: 'Good session',
      sessionData: {
        schemaVersion: 1,
        privateInternalValue: 'must-not-export',
      },
      createdAt: new Date('2026-08-02T11:01:00.000Z'),
    });

    await database.db.insert(workoutSessionExercises).values({
      id: sessionExerciseRowId,
      userId,
      workoutSessionId: sessionId,
      exerciseId: templateExerciseId,
      exerciseName: 'Bench Press',
      exerciseOrder: 0,
      createdAt: new Date('2026-08-02T10:05:00.000Z'),
      updatedAt: new Date('2026-08-02T10:05:00.000Z'),
    });

    await database.db.insert(workoutSets).values({
      id: setId,
      userId,
      workoutSessionId: sessionId,
      workoutSessionExerciseId: sessionExerciseRowId,
      exerciseId: templateExerciseId,
      exerciseName: 'Bench Press',
      setOrder: 0,
      weight: 80,
      reps: 8,
      completed: true,
      targetRpe: 8,
      actualRpe: 8.5,
      createdAt: new Date('2026-08-02T10:10:00.000Z'),
      updatedAt: new Date('2026-08-02T10:10:00.000Z'),
    });

    await database.db.insert(trainingPrograms).values({
      id: programId,
      userId,
      name: 'Four Day Program',
      description: 'Eight week block',
      goal: 'hypertrophy',
      difficulty: 'intermediate',
      durationWeeks: 8,
      isActive: true,
      startedAt: new Date('2026-08-01T00:00:00.000Z'),
      programData: {
        schemaVersion: 1,
        days: [
          {
            id: programDayId,
            weekday: 'monday',
            workoutTemplateId: templateId,
            workoutTemplateName: 'Upper Day',
            notes: 'Controlled tempo',
            restDay: false,
          },
        ],
        progression: {
          targetReps: 10,
          targetWeight: 82.5,
          rir: 2,
          strategy: 'double progression',
        },
        isCustom: true,
        metadata: { privateProgramValue: 'must-not-export' },
        cadencePerWeek: 4,
      },
      createdAt: new Date('2026-08-01T00:00:00.000Z'),
      updatedAt: new Date('2026-08-01T01:00:00.000Z'),
    });

    await database.db.insert(customExercises).values({
      id: customExerciseId,
      userId,
      name: 'Cable Fly Variant',
      muscleGroup: 'chest',
      isCustom: true,
      exerciseData: {
        schemaVersion: 1,
        aliases: ['Cable fly'],
        category: 'strength',
        primaryMuscles: ['chest'],
        secondaryMuscles: ['front delts'],
        equipment: ['cable'],
        movementPattern: ['horizontal adduction'],
        difficulty: 'intermediate',
        exerciseType: 'isolation',
        unilateral: false,
        tags: ['hypertrophy'],
        instructions: ['Keep the shoulder blades stable.'],
        tips: ['Use a controlled eccentric.'],
        commonMistakes: ['Excessive shoulder rotation.'],
        estimatedSetupTime: 45,
        notes: 'User note',
        source: 'user',
        favorite: true,
        metadata: { importedRecordId: 'must-not-export' },
      },
      createdAt: new Date('2026-08-03T00:00:00.000Z'),
      updatedAt: new Date('2026-08-03T01:00:00.000Z'),
    });

    return {
      templateId,
      templateExerciseId,
      sourceSetId,
      coachRunId,
      sourceSessionId,
      sessionId,
      sessionExerciseRowId,
      setId,
      programId,
      programDayId,
      customExerciseId,
    };
  };

  const waitForBlockedTemplateRead = async (): Promise<void> => {
    if (!pool) throw new Error('Test pool was not initialized');
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await pool.query<{ blocked: boolean }>(
        `select exists (
           select 1 from pg_stat_activity
           where datname = $1
             and pid <> pg_backend_pid()
             and wait_event_type = 'Lock'
             and query ilike '%workout_templates%'
         ) as blocked;`,
        [databaseName],
      );
      if (rows[0]?.blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(
      'Export repository did not reach the blocked template read',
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

  it('returns only allowlisted owner workout data', async () => {
    const owner = await insertUser({ email: 'owner-workouts@example.com' });
    const other = await insertUser({ email: 'other-workouts@example.com' });
    const internalIds = await insertOwnerWorkouts(owner.id);
    await insertOwnerWorkouts(other.id);

    const records = await repository().loadForUser(owner.id);
    expect(records).not.toBeNull();
    if (!records) return;
    const projection = projectDataAccessExportWorkouts(records);

    expect(projection).toMatchObject({
      schemaVersion: 1,
      surfaceId: 'workouts_programs_and_exercises',
      workoutTemplates: [
        {
          name: 'Upper Day',
          prescription: [{ exerciseName: 'Bench Press', weight: 80 }],
          coachStrategy: 'progress',
        },
      ],
      workoutSessions: [
        {
          status: 'completed',
          exercises: [
            {
              exerciseName: 'Bench Press',
              sets: [{ weight: 80, reps: 8, actualRpe: 8.5 }],
            },
          ],
        },
      ],
      trainingPrograms: [
        {
          name: 'Four Day Program',
          cadencePerWeek: 4,
          days: [{ workoutTemplateName: 'Upper Day' }],
        },
      ],
      customExercises: [
        {
          name: 'Cable Fly Variant',
          primaryMuscles: ['chest'],
          favorite: true,
        },
      ],
    });

    const serialized = JSON.stringify(projection);
    for (const forbidden of [
      owner.id,
      other.id,
      owner.passwordHash,
      other.passwordHash,
      ...Object.values(internalIds),
      'internal-code',
      'privateInternalValue',
      'privateProgramValue',
      'importedRecordId',
      'userId',
      'deviceId',
      'updatedBy',
      'revision',
      'deletedAt',
      'templateData',
      'sessionData',
      'programData',
      'exerciseData',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('excludes missing or deleted owners and tombstoned rows', async () => {
    expect(await repository().loadForUser(randomUUID())).toBeNull();
    const deleted = await insertUser({
      email: 'deleted-workouts@example.com',
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    await insertOwnerWorkouts(deleted.id);
    expect(await repository().loadForUser(deleted.id)).toBeNull();

    if (!database) throw new Error('Test database was not initialized');
    const owner = await insertUser({ email: 'tombstone-workouts@example.com' });
    await database.db.insert(workoutTemplates).values({
      userId: owner.id,
      name: 'Deleted Template',
      goal: 'custom',
      difficulty: 'custom',
      durationWeeks: 1,
      cadencePerWeek: 1,
      templateData: {
        schemaVersion: 1,
        duration: '30 min',
        exercises: [],
        isCustom: true,
      },
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    const records = await repository().loadForUser(owner.id);
    expect(records?.workoutTemplates).toEqual([]);
  });

  it('fails closed on inconsistent normalized set relationships', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const owner = await insertUser({ email: 'invalid-workouts@example.com' });
    await insertOwnerWorkouts(owner.id);
    await database.db
      .update(workoutSets)
      .set({ exerciseName: 'Mismatched name' });

    await expect(repository().loadForUser(owner.id)).rejects.toBeInstanceOf(
      ValidationRepositoryError,
    );
  });

  it('uses one repeatable-read snapshot across all workout tables', async () => {
    if (!pool || !database)
      throw new Error('Test database was not initialized');
    const owner = await insertUser({ email: 'snapshot-workouts@example.com' });

    let blocker: PoolClient | null = await pool.connect();
    await blocker.query('begin;');
    await blocker.query(
      'lock table workout_templates in access exclusive mode;',
    );

    try {
      const firstRead = repository().loadForUser(owner.id);
      await waitForBlockedTemplateRead();
      await database.db.insert(customExercises).values({
        userId: owner.id,
        name: 'Later Exercise',
        isCustom: true,
        exerciseData: {
          schemaVersion: 1,
          aliases: [],
          primaryMuscles: ['back'],
          secondaryMuscles: [],
          equipment: [],
          movementPattern: [],
          difficulty: 'beginner',
          exerciseType: 'compound',
          unilateral: false,
          tags: [],
          instructions: [],
          tips: [],
          commonMistakes: [],
          source: 'user',
          favorite: false,
        },
      });
      await blocker.query('commit;');
      blocker.release();
      blocker = null;

      const firstRecords = await firstRead;
      expect(firstRecords?.customExercises).toHaveLength(0);
      const secondRecords = await repository().loadForUser(owner.id);
      expect(secondRecords?.customExercises).toHaveLength(1);
    } finally {
      await releaseLock(blocker);
    }
  });
});
