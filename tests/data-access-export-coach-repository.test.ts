import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { ValidationRepositoryError } from '../src/lib/repository-errors.js';
import { projectDataAccessExportCoach } from '../src/privacy/data-access-export-coach-projection.js';
import { DataAccessExportCoachRepository } from '../src/repositories/data-access-export-coach-repository.js';
import { coachAgentRuns } from '../src/schema/coach/coach-agent-runs.js';
import { coachRuns } from '../src/schema/coach/coach-runs.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = 'smart_fitness_backend_export_coach_repository_test';
const testDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
if (testDatabaseUrl) testDatabaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('data access export Coach repository', () => {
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

  const repository = () => {
    if (!database) throw new Error('Test database was not initialized');
    return new DataAccessExportCoachRepository(database.db);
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
      deletedAt: input.deletedAt ?? null,
    });
    return { id, passwordHash };
  };

  const insertCompletedStrengthRun = async (
    userId: string,
  ): Promise<{ runId: string; stageId: string }> => {
    if (!database) throw new Error('Test database was not initialized');
    const runId = randomUUID();
    const stageId = randomUUID();
    await database.db.insert(coachRuns).values({
      id: runId,
      userId,
      domain: 'strength',
      requestType: 'session_review',
      status: 'completed',
      idempotencyKey: `private-idempotency-${randomUUID()}`,
      requestData: { requestedSessionId: 'private-request-session-id' },
      contextSnapshot: {
        schemaVersion: 1,
        sourceSessionId: 'private-context-session-id',
      },
      result: {
        kind: 'strength-session-review',
        primarySessionId: 'private-primary-session-id',
        metrics: {
          completedSets: 3,
          totalReps: 24,
          totalTonnage: 2_400,
          averageActualRpe: 8,
          byExercise: [{ exerciseId: 'private-exercise-id' }],
        },
      },
      policyVersions: { internalPolicy: 'private-policy-version' },
      requestedAt: new Date('2026-08-05T10:00:00.000Z'),
      startedAt: new Date('2026-08-05T10:00:01.000Z'),
      completedAt: new Date('2026-08-05T10:00:02.000Z'),
      createdAt: new Date('2026-08-05T10:00:00.000Z'),
      updatedAt: new Date('2026-08-05T10:00:02.000Z'),
    });
    await database.db.insert(coachAgentRuns).values({
      id: stageId,
      coachRunId: runId,
      userId,
      sequence: 1,
      agentName: 'strength-metrics',
      status: 'completed',
      policyVersion: 'private-stage-policy',
      inputSnapshot: { apiKey: 'private-input-secret' },
      output: { hiddenReasoning: 'private-output-reasoning' },
      startedAt: new Date('2026-08-05T10:00:01.000Z'),
      completedAt: new Date('2026-08-05T10:00:02.000Z'),
      createdAt: new Date('2026-08-05T10:00:01.000Z'),
      updatedAt: new Date('2026-08-05T10:00:02.000Z'),
    });
    return { runId, stageId };
  };

  it('returns only allowlisted owner run history and stages', async () => {
    const owner = await insertUser({ email: 'coach-owner@example.com' });
    const other = await insertUser({ email: 'coach-other@example.com' });
    const ownerInternal = await insertCompletedStrengthRun(owner.id);
    const otherInternal = await insertCompletedStrengthRun(other.id);

    if (!database) throw new Error('Test database was not initialized');
    await database.db.insert(coachRuns).values({
      userId: owner.id,
      domain: 'nutrition',
      requestType: 'nutrition_review',
      status: 'failed',
      requestData: { privateRequest: true },
      result: null,
      error: {
        code: 'COACH_PROVIDER_FAILED',
        message: 'private provider diagnostic',
        details: { providerToken: 'private-provider-secret' },
      },
      policyVersions: { provider: 'private-provider-model' },
      requestedAt: new Date('2026-08-05T11:00:00.000Z'),
      completedAt: new Date('2026-08-05T11:00:01.000Z'),
    });

    const records = await repository().loadForUser(owner.id);
    expect(records).not.toBeNull();
    if (!records) return;
    const projection = projectDataAccessExportCoach(records);
    expect(projection).toMatchObject({
      schemaVersion: 1,
      surfaceId: 'coach_reviews_proposals_and_run_history',
      runs: [
        {
          domain: 'strength',
          requestType: 'session_review',
          outcome: {
            resultKind: 'strength-session-review',
            strengthMetrics: { completedSets: 3, totalTonnage: 2_400 },
          },
          stages: [{ sequence: 1, name: 'strength-metrics' }],
        },
        {
          domain: 'nutrition',
          requestType: 'nutrition_review',
          status: 'failed',
          outcome: { errorCode: 'COACH_PROVIDER_FAILED' },
        },
      ],
    });

    const serialized = JSON.stringify(projection);
    for (const forbidden of [
      owner.id,
      other.id,
      owner.passwordHash,
      other.passwordHash,
      ownerInternal.runId,
      ownerInternal.stageId,
      otherInternal.runId,
      otherInternal.stageId,
      'private-idempotency',
      'private-request-session-id',
      'private-context-session-id',
      'private-primary-session-id',
      'private-exercise-id',
      'private-policy-version',
      'private-stage-policy',
      'private-input-secret',
      'private-output-reasoning',
      'private provider diagnostic',
      'private-provider-secret',
      'private-provider-model',
      'requestData',
      'contextSnapshot',
      'inputSnapshot',
      'output',
      'policyVersions',
      'idempotencyKey',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('excludes missing and deleted owners', async () => {
    expect(await repository().loadForUser(randomUUID())).toBeNull();
    const deleted = await insertUser({
      email: 'deleted-coach@example.com',
      deletedAt: new Date('2026-08-05T12:00:00.000Z'),
    });
    await insertCompletedStrengthRun(deleted.id);
    expect(await repository().loadForUser(deleted.id)).toBeNull();
  });

  it('fails closed when an agent stage owner differs from its run owner', async () => {
    if (!database) throw new Error('Test database was not initialized');
    const owner = await insertUser({ email: 'stage-owner@example.com' });
    const other = await insertUser({ email: 'stage-other@example.com' });
    const { runId } = await insertCompletedStrengthRun(owner.id);
    await database.db.insert(coachAgentRuns).values({
      coachRunId: runId,
      userId: other.id,
      sequence: 2,
      agentName: 'mismatched-owner-stage',
      status: 'completed',
      inputSnapshot: {},
      startedAt: new Date('2026-08-05T10:00:01.000Z'),
      completedAt: new Date('2026-08-05T10:00:02.000Z'),
    });
    await expect(repository().loadForUser(owner.id)).rejects.toBeInstanceOf(
      ValidationRepositoryError,
    );
  });

  const waitForBlockedStageRead = async (): Promise<void> => {
    if (!pool) throw new Error('Test pool was not initialized');
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await pool.query<{ blocked: boolean }>(
        `select exists (
           select 1 from pg_stat_activity
           where datname = $1
             and pid <> pg_backend_pid()
             and wait_event_type = 'Lock'
             and query ilike '%coach_agent_runs%'
         ) as blocked;`,
        [databaseName],
      );
      if (rows[0]?.blocked) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('Coach export did not reach the blocked stage read');
  };

  const releaseLock = async (client: PoolClient | null): Promise<void> => {
    if (!client) return;
    try {
      await client.query('rollback;');
    } finally {
      client.release();
    }
  };

  it('keeps run and stage reads inside one repeatable-read snapshot', async () => {
    if (!pool || !database)
      throw new Error('Test database was not initialized');
    const owner = await insertUser({ email: 'snapshot-coach@example.com' });
    await insertCompletedStrengthRun(owner.id);

    let blocker: PoolClient | null = await pool.connect();
    await blocker.query('begin;');
    await blocker.query(
      'lock table coach_agent_runs in access exclusive mode;',
    );

    try {
      const firstRead = repository().loadForUser(owner.id);
      await waitForBlockedStageRead();
      await database.db.insert(coachRuns).values({
        userId: owner.id,
        domain: 'nutrition',
        requestType: 'nutrition_review',
        status: 'queued',
        requestData: {},
        policyVersions: {},
        requestedAt: new Date('2026-08-05T12:00:00.000Z'),
      });
      await blocker.query('commit;');
      blocker.release();
      blocker = null;

      const firstRecords = await firstRead;
      expect(firstRecords).toHaveLength(1);
      const secondRecords = await repository().loadForUser(owner.id);
      expect(secondRecords).toHaveLength(2);
    } finally {
      await releaseLock(blocker);
    }
  });
});
