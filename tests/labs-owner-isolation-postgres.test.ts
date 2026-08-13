import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createDatabase } from '../src/db/client.js';
import { LabReadRepository } from '../src/repositories/lab-read-repository.js';
import { LabRepository } from '../src/repositories/lab-repository.js';
import {
  labDocuments,
  labResultDrafts,
  labResults,
} from '../src/schema/labs.js';
import { users } from '../src/schema/users.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_labs_owner_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

runTests('Labs owner isolation against PostgreSQL', () => {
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
    await database?.pool.query('truncate users cascade;');
  });

  afterAll(async () => {
    await database?.pool.end();
    if (adminPool) {
      await adminPool.query(
        `select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid();`,
        [databaseName],
      );
      await adminPool.query(`drop database if exists "${databaseName}";`);
      await adminPool.end();
    }
  });

  it('never resolves another owner document or result rows', async () => {
    const ownerA = randomUUID();
    const ownerB = randomUUID();
    const documentA = randomUUID();
    const documentB = randomUUID();
    const draftA = randomUUID();
    const draftB = randomUUID();
    const collectedAt = new Date('2026-08-01T12:00:00.000Z');

    await database!.db.insert(users).values([
      {
        id: ownerA,
        email: `owner-a-${ownerA}@example.test`,
        passwordHash: 'hash-a',
      },
      {
        id: ownerB,
        email: `owner-b-${ownerB}@example.test`,
        passwordHash: 'hash-b',
      },
    ]);
    await database!.db.insert(labDocuments).values([
      {
        id: documentA,
        userId: ownerA,
        status: 'confirmed',
        originalFileName: 'a.pdf',
        mediaType: 'application/pdf',
        declaredByteSize: 100,
        objectKey: `private/labs/v1/${ownerA}/${documentA}/source.pdf`,
        collectedAt,
        confirmedAt: collectedAt,
      },
      {
        id: documentB,
        userId: ownerB,
        status: 'confirmed',
        originalFileName: 'b.pdf',
        mediaType: 'application/pdf',
        declaredByteSize: 100,
        objectKey: `private/labs/v1/${ownerB}/${documentB}/source.pdf`,
        collectedAt,
        confirmedAt: collectedAt,
      },
    ]);
    await database!.db.insert(labResultDrafts).values([
      {
        id: draftA,
        documentId: documentA,
        sourceIndex: 0,
        sourceLabel: 'Glucose',
        sourceValue: 5,
        sourceUnit: 'mmol/L',
        markerConfidence: 1,
        valueConfidence: 1,
        unitConfidence: 1,
        normalizedMarkerId: 'glucose',
        normalizedValue: 5,
        normalizedUnit: 'mmol/L',
        semanticState: 'in_range',
        reviewState: 'accepted',
      },
      {
        id: draftB,
        documentId: documentB,
        sourceIndex: 0,
        sourceLabel: 'Glucose',
        sourceValue: 12,
        sourceUnit: 'mmol/L',
        markerConfidence: 1,
        valueConfidence: 1,
        unitConfidence: 1,
        normalizedMarkerId: 'glucose',
        normalizedValue: 12,
        normalizedUnit: 'mmol/L',
        semanticState: 'out_of_range',
        reviewState: 'accepted',
      },
    ]);
    await database!.db.insert(labResults).values([
      {
        userId: ownerA,
        documentId: documentA,
        sourceDraftId: draftA,
        markerId: 'glucose',
        value: 5,
        unit: 'mmol/L',
        sourceValue: 5,
        sourceUnit: 'mmol/L',
        referenceLow: 3.9,
        referenceHigh: 5.5,
        referenceUnit: 'mmol/L',
        semanticState: 'in_range',
        collectedAt,
      },
      {
        userId: ownerB,
        documentId: documentB,
        sourceDraftId: draftB,
        markerId: 'glucose',
        value: 12,
        unit: 'mmol/L',
        sourceValue: 12,
        sourceUnit: 'mmol/L',
        referenceLow: 3.9,
        referenceHigh: 5.5,
        referenceUnit: 'mmol/L',
        semanticState: 'out_of_range',
        collectedAt,
      },
    ]);

    const documents = new LabRepository(database!.db);
    const reads = new LabReadRepository(database!.db);

    await expect(
      documents.getOwnedDocument(ownerA, documentB),
    ).resolves.toBeNull();
    await expect(
      reads.listDocumentResults({ userId: ownerA, documentId: documentB }),
    ).resolves.toEqual([]);

    const ownerAHistory = await reads.listMarkerHistory({
      userId: ownerA,
      markerId: 'glucose',
    });
    expect(ownerAHistory).toHaveLength(1);
    expect(ownerAHistory[0]).toMatchObject({
      userId: ownerA,
      documentId: documentA,
      value: 5,
    });

    const ownerALatest = await reads.listLatestMarkers(ownerA);
    expect(ownerALatest).toHaveLength(1);
    expect(ownerALatest[0]).toMatchObject({
      userId: ownerA,
      documentId: documentA,
      semanticState: 'in_range',
    });
  });
});
