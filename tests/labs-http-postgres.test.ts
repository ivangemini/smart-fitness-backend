import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { Database } from '../src/db/client.js';
import {
  labDocuments,
  labResultDrafts,
  labResults,
} from '../src/schema/labs.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_labs_http_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

const authSecrets = {
  access: 'labs-http-access-secret-00000000000000000000000000001',
  refresh: 'labs-http-refresh-secret-0000000000000000000000000002',
};

process.env.AUTH_ACCESS_TOKEN_SECRET = authSecrets.access;
process.env.AUTH_REFRESH_TOKEN_SECRET = authSecrets.refresh;
process.env.AUTH_ACCESS_TOKEN_TTL_SECONDS = '900';
process.env.AUTH_REFRESH_TOKEN_TTL_SECONDS = '3600';
process.env.AUTH_ISSUER = 'smart-fitness-backend';
process.env.AUTH_AUDIENCE = 'smart-fitness-backend';

const testConfig = {
  NODE_ENV: 'test' as const,
  PORT: 3000,
  HOST: '127.0.0.1',
  DATABASE_URL: databaseUrl?.toString() ?? '',
  LOG_LEVEL: 'silent' as const,
  APP_VERSION: '1.0.0-test',
};

type AuthBody = {
  user: { id: string };
  accessToken: string;
};

type TestIdentity = {
  userId: string;
  accessToken: string;
};

runTests('Labs HTTP boundary against PostgreSQL', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  let app: ReturnType<typeof createApp> | null = null;
  let database: Database | null = null;

  beforeAll(async () => {
    if (!adminPool || !databaseUrl) return;
    await adminPool.query(`create database "${databaseName}";`);
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
      stdio: 'inherit',
    });
    app = createApp({ config: testConfig });
    database = (app as unknown as { db: Database }).db;
    await app.ready();
  }, 120_000);

  beforeEach(async () => {
    await database?.pool.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    await app?.close();
    await adminPool?.query(`drop database if exists "${databaseName}";`);
    await adminPool?.end();
  });

  const register = async (label: string): Promise<TestIdentity> => {
    const response = await app!.inject({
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
    const body = response.json() as AuthBody;
    return { userId: body.user.id, accessToken: body.accessToken };
  };

  const seedConfirmedPanel = async (input: {
    userId: string;
    collectedAt: Date;
    markerId: string;
    value: number;
    semanticState: 'in_range' | 'borderline' | 'out_of_range';
  }) => {
    const documentId = randomUUID();
    const draftId = randomUUID();
    const resultId = randomUUID();
    const now = new Date();

    await database!.db.insert(labDocuments).values({
      id: documentId,
      userId: input.userId,
      status: 'confirmed',
      originalFileName: `${documentId}.pdf`,
      mediaType: 'application/pdf',
      declaredByteSize: 1024,
      objectKey: `private/labs/v1/${input.userId}/${documentId}/source.pdf`,
      uploadedAt: now,
      collectedAt: input.collectedAt,
      confirmedAt: now,
    });
    await database!.db.insert(labResultDrafts).values({
      id: draftId,
      documentId,
      sourceIndex: 0,
      sourceLabel: input.markerId,
      sourceValue: input.value,
      sourceUnit: 'mmol/L',
      referenceLow: 3,
      referenceHigh: 6,
      referenceUnit: 'mmol/L',
      markerConfidence: 1,
      valueConfidence: 1,
      unitConfidence: 1,
      referenceIntervalConfidence: 1,
      normalizedMarkerId: input.markerId,
      normalizedValue: input.value,
      normalizedUnit: 'mmol/L',
      semanticState: input.semanticState,
      reviewState: 'accepted',
    });
    await database!.db.insert(labResults).values({
      id: resultId,
      userId: input.userId,
      documentId,
      sourceDraftId: draftId,
      markerId: input.markerId,
      value: input.value,
      unit: 'mmol/L',
      sourceValue: input.value,
      sourceUnit: 'mmol/L',
      referenceLow: 3,
      referenceHigh: 6,
      referenceUnit: 'mmol/L',
      semanticState: input.semanticState,
      collectedAt: input.collectedAt,
    });

    return { documentId, resultId };
  };

  it('keeps import fail-closed while exposing authenticated capability state', async () => {
    const alice = await register('Alice');

    const unauthenticated = await app!.inject({
      method: 'GET',
      url: '/v1/labs/capabilities',
    });
    expect(unauthenticated.statusCode).toBe(401);

    const capabilities = await app!.inject({
      method: 'GET',
      url: '/v1/labs/capabilities',
      headers: { authorization: `Bearer ${alice.accessToken}` },
    });
    expect(capabilities.statusCode).toBe(200);
    expect(capabilities.json()).toEqual({
      uploadConfigured: false,
      processingAvailable: false,
      importAvailable: false,
      reviewRequired: true,
    });

    const upload = await app!.inject({
      method: 'POST',
      url: '/v1/labs/documents/uploads',
      headers: { authorization: `Bearer ${alice.accessToken}` },
      payload: {
        originalFileName: 'labs.pdf',
        mediaType: 'application/pdf',
        declaredByteSize: 1024,
      },
    });
    expect(upload.statusCode).toBe(503);
    expect(upload.json()).toMatchObject({
      code: 'LAB_DOCUMENT_IMPORT_UNAVAILABLE',
    });
  });

  it('does not expose another owner through documents, results, markers, history or comparison', async () => {
    const alice = await register('Alice');
    const bob = await register('Bob');
    const alicePrevious = await seedConfirmedPanel({
      userId: alice.userId,
      collectedAt: new Date('2026-07-01T08:00:00.000Z'),
      markerId: 'glucose',
      value: 6.5,
      semanticState: 'out_of_range',
    });
    const aliceCurrent = await seedConfirmedPanel({
      userId: alice.userId,
      collectedAt: new Date('2026-08-01T08:00:00.000Z'),
      markerId: 'glucose',
      value: 5.5,
      semanticState: 'in_range',
    });
    const bobPanel = await seedConfirmedPanel({
      userId: bob.userId,
      collectedAt: new Date('2026-08-02T08:00:00.000Z'),
      markerId: 'glucose',
      value: 4.8,
      semanticState: 'in_range',
    });

    const headers = { authorization: `Bearer ${alice.accessToken}` };
    const documents = await app!.inject({
      method: 'GET',
      url: '/v1/labs/documents',
      headers,
    });
    expect(documents.statusCode).toBe(200);
    const documentIds = (
      documents.json() as { documents: Array<{ id: string }> }
    ).documents.map(({ id }) => id);
    expect(documentIds).toContain(alicePrevious.documentId);
    expect(documentIds).toContain(aliceCurrent.documentId);
    expect(documentIds).not.toContain(bobPanel.documentId);

    const foreignResults = await app!.inject({
      method: 'GET',
      url: `/v1/labs/documents/${bobPanel.documentId}/results`,
      headers,
    });
    expect(foreignResults.statusCode).toBe(200);
    expect(foreignResults.json()).toEqual({ results: [] });

    const markers = await app!.inject({
      method: 'GET',
      url: '/v1/labs/markers?limit=20',
      headers,
    });
    expect(markers.statusCode).toBe(200);
    expect(
      (markers.json() as { markers: Array<{ id: string }> }).markers.some(
        ({ id }) => id === bobPanel.resultId,
      ),
    ).toBe(false);

    const history = await app!.inject({
      method: 'GET',
      url: '/v1/labs/markers/glucose/history?limit=20',
      headers,
    });
    expect(history.statusCode).toBe(200);
    const historyIds = (
      history.json() as { results: Array<{ id: string }> }
    ).results.map(({ id }) => id);
    expect(historyIds).toContain(alicePrevious.resultId);
    expect(historyIds).toContain(aliceCurrent.resultId);
    expect(historyIds).not.toContain(bobPanel.resultId);

    const ownComparison = await app!.inject({
      method: 'GET',
      url: `/v1/labs/compare?previousDocumentId=${alicePrevious.documentId}&currentDocumentId=${aliceCurrent.documentId}`,
      headers,
    });
    expect(ownComparison.statusCode).toBe(200);
    expect(ownComparison.json()).toMatchObject({
      comparison: {
        previousDocumentId: alicePrevious.documentId,
        currentDocumentId: aliceCurrent.documentId,
        interpretation: 'classification_movement_only',
      },
    });

    const foreignComparison = await app!.inject({
      method: 'GET',
      url: `/v1/labs/compare?previousDocumentId=${aliceCurrent.documentId}&currentDocumentId=${bobPanel.documentId}`,
      headers,
    });
    expect(foreignComparison.statusCode).toBe(404);
    expect(foreignComparison.json()).toMatchObject({
      code: 'LAB_PANEL_NOT_AVAILABLE',
    });
  });

  it('rejects malformed and unbounded HTTP query input', async () => {
    const alice = await register('Alice');
    const headers = { authorization: `Bearer ${alice.accessToken}` };

    const badLimit = await app!.inject({
      method: 'GET',
      url: '/v1/labs/markers?limit=100000',
      headers,
    });
    expect(badLimit.statusCode).toBe(400);

    const badComparison = await app!.inject({
      method: 'GET',
      url: '/v1/labs/compare?previousDocumentId=nope&currentDocumentId=still-nope',
      headers,
    });
    expect(badComparison.statusCode).toBe(400);
  });
});
