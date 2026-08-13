import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import { createDatabase, type Database } from '../src/db/client.js';
import { labDocuments } from '../src/schema/labs.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_labs_retry_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'labs-retry-access-secret-00000000000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'labs-retry-refresh-secret-0000000000000000000000000002';
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const config = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: databaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

type Identity = { userId: string; accessToken: string };

runTests('Labs retry HTTP lifecycle against PostgreSQL', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  let database: Database | null = null;
  let disabledApp: ReturnType<typeof createApp> | null = null;
  let enabledApp: ReturnType<typeof createApp> | null = null;

  beforeAll(async () => {
    if (!adminPool || !databaseUrl) return;
    await adminPool.query(`create database "${databaseName}";`);
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
      stdio: 'inherit',
    });
    database = createDatabase(databaseUrl.toString());
    disabledApp = createApp({
      config,
      db: database,
      labProcessingAvailable: false,
    });
    enabledApp = createApp({
      config,
      db: database,
      labProcessingAvailable: true,
    });
    await disabledApp.ready();
    await enabledApp.ready();
  }, 120_000);

  beforeEach(async () => {
    await database?.pool.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    await disabledApp?.close();
    await enabledApp?.close();
    await database?.pool.end();
    await adminPool?.query(`drop database if exists "${databaseName}";`);
    await adminPool?.end();
  });

  const register = async (label: string): Promise<Identity> => {
    const response = await enabledApp!.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email: `${label}-${randomUUID()}@example.com`,
        password: 'StrongPass123!',
        displayName: label,
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      user: { id: string };
      accessToken: string;
    };
    return { userId: body.user.id, accessToken: body.accessToken };
  };

  const failedDocument = async (userId: string) => {
    const id = randomUUID();
    await database!.db.insert(labDocuments).values({
      id,
      userId,
      status: 'failed',
      originalFileName: `${id}.png`,
      mediaType: 'image/png',
      declaredByteSize: 2048,
      objectKey: `private/labs/v1/${userId}/${id}/source.png`,
      uploadedAt: new Date(),
      failureCode: 'provider_failed',
    });
    return id;
  };

  it('fails closed before mutation when processing is unavailable', async () => {
    const alice = await register('Alice');
    const documentId = await failedDocument(alice.userId);
    const response = await disabledApp!.inject({
      method: 'POST',
      url: `/v1/labs/documents/${documentId}/retry`,
      headers: { authorization: `Bearer ${alice.accessToken}` },
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      code: 'LAB_PROCESSING_UNAVAILABLE',
    });

    const persisted = await database!.pool.query<{ status: string }>(
      'select status from lab_documents where id = $1;',
      [documentId],
    );
    expect(persisted.rows[0]?.status).toBe('failed');
  });

  it('retries only the owned failed document and allows exactly one transition', async () => {
    const alice = await register('Alice');
    const bob = await register('Bob');
    const aliceDocumentId = await failedDocument(alice.userId);
    const bobDocumentId = await failedDocument(bob.userId);
    const headers = { authorization: `Bearer ${alice.accessToken}` };

    const foreign = await enabledApp!.inject({
      method: 'POST',
      url: `/v1/labs/documents/${bobDocumentId}/retry`,
      headers,
    });
    expect(foreign.statusCode).toBe(409);
    expect(foreign.json()).toMatchObject({ code: 'LAB_RETRY_NOT_AVAILABLE' });

    const own = await enabledApp!.inject({
      method: 'POST',
      url: `/v1/labs/documents/${aliceDocumentId}/retry`,
      headers,
    });
    expect(own.statusCode).toBe(200);
    expect(own.json()).toMatchObject({
      document: { id: aliceDocumentId, status: 'uploaded' },
    });

    const replay = await enabledApp!.inject({
      method: 'POST',
      url: `/v1/labs/documents/${aliceDocumentId}/retry`,
      headers,
    });
    expect(replay.statusCode).toBe(409);
    expect(replay.json()).toMatchObject({ code: 'LAB_RETRY_NOT_AVAILABLE' });

    const jobs = await database!.pool.query<{ count: string }>(
      'select count(*)::text as count from lab_processing_jobs where document_id = $1 and status = $2;',
      [aliceDocumentId, 'queued'],
    );
    expect(jobs.rows[0]?.count).toBe('1');

    const bobState = await database!.pool.query<{ status: string }>(
      'select status from lab_documents where id = $1;',
      [bobDocumentId],
    );
    expect(bobState.rows[0]?.status).toBe('failed');
  });
});
