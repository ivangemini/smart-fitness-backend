import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { LabInterpretationRunRepository } from '../src/repositories/lab-interpretation-run-repository.js';
import { labDocuments } from '../src/schema/labs.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_labs_audit_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('Labs interpretation audit against PostgreSQL', () => {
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
    await database?.pool.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    await database?.pool.end();
    await adminPool?.query(`drop database if exists "${databaseName}";`);
    await adminPool?.end();
  });

  const seedDocument = async () => {
    const userId = randomUUID();
    const documentId = randomUUID();
    await database!.db.insert(users).values({
      id: userId,
      email: `${userId}@example.com`,
      passwordHash: 'hash',
    });
    await database!.db.insert(labDocuments).values({
      id: documentId,
      userId,
      status: 'confirmed',
      originalFileName: 'panel.pdf',
      mediaType: 'application/pdf',
      declaredByteSize: 100,
      objectKey: `private/labs/v1/${userId}/${documentId}/panel.pdf`,
      collectedAt: new Date('2026-08-01T12:00:00.000Z'),
      confirmedAt: new Date('2026-08-01T12:01:00.000Z'),
    });
    return { userId, documentId };
  };

  it('records one terminal success transition and refuses terminal rewrite', async () => {
    const { userId, documentId } = await seedDocument();
    const repository = new LabInterpretationRunRepository(database!.db);
    const run = await repository.start({
      userId,
      documentId,
      contextVersion: 1,
      inputMarkerCount: 3,
      previousDocumentId: null,
      now: new Date('2026-08-13T10:00:00.000Z'),
    });

    await expect(
      repository.succeed({
        runId: run.id,
        userId,
        provider: 'test',
        model: 'model',
        outputVersion: 1,
        findingCount: 2,
        latencyMs: 25,
        inputTokens: 100,
        outputTokens: 20,
        now: new Date('2026-08-13T10:00:01.000Z'),
      }),
    ).resolves.toMatchObject({ status: 'succeeded', findingCount: 2 });

    await expect(
      repository.fail({
        runId: run.id,
        userId,
        errorCode: 'SHOULD_NOT_REWRITE',
        now: new Date('2026-08-13T10:00:02.000Z'),
      }),
    ).resolves.toBeNull();
  });

  it('enforces current and previous document ownership at the database boundary', async () => {
    const first = await seedDocument();
    const second = await seedDocument();
    const repository = new LabInterpretationRunRepository(database!.db);

    await expect(
      repository.start({
        userId: first.userId,
        documentId: second.documentId,
        contextVersion: 1,
        inputMarkerCount: 1,
        previousDocumentId: null,
        now: new Date('2026-08-13T10:00:00.000Z'),
      }),
    ).rejects.toThrow();

    await expect(
      repository.start({
        userId: first.userId,
        documentId: first.documentId,
        contextVersion: 1,
        inputMarkerCount: 1,
        previousDocumentId: second.documentId,
        now: new Date('2026-08-13T10:00:00.000Z'),
      }),
    ).rejects.toThrow();
  });
});
