import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { Pool } from 'pg';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { createApp } from '../src/app/createApp.js';
import type { Database } from '../src/db/client.js';
import type { LabInterpretationExecutionProvider } from '../src/services/labs/index.js';
import { labInterpretationRuns } from '../src/schema/lab-interpretation-runs.js';
import {
  labDocuments,
  labResultDrafts,
  labResults,
} from '../src/schema/labs.js';

const baseDatabaseUrl = process.env.DATABASE_URL;
const runTests = baseDatabaseUrl ? describe : describe.skip;
const databaseName = `smart_fitness_labs_interpret_http_${randomUUID().replaceAll('-', '')}`;
const databaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;
const adminDatabaseUrl = baseDatabaseUrl ? new URL(baseDatabaseUrl) : null;

if (databaseUrl) databaseUrl.pathname = `/${databaseName}`;
if (adminDatabaseUrl) adminDatabaseUrl.pathname = '/postgres';

process.env.AUTH_ACCESS_TOKEN_SECRET =
  'labs-interpret-http-access-secret-000000000000000000001';
process.env.AUTH_REFRESH_TOKEN_SECRET =
  'labs-interpret-http-refresh-secret-00000000000000000002';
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

type AuthBody = { user: { id: string }; accessToken: string };
type Identity = { userId: string; accessToken: string };

runTests('Labs interpretation HTTP boundary against PostgreSQL', () => {
  const adminPool = adminDatabaseUrl
    ? new Pool({ connectionString: adminDatabaseUrl.toString() })
    : null;
  let disabledApp: ReturnType<typeof createApp> | null = null;
  let enabledApp: ReturnType<typeof createApp> | null = null;
  let database: Database | null = null;
  const generate = vi.fn<LabInterpretationExecutionProvider['generate']>();

  beforeAll(async () => {
    if (!adminPool || !databaseUrl) return;
    await adminPool.query(`create database "${databaseName}";`);
    execSync('npm run db:migrate', {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: databaseUrl.toString() },
      stdio: 'inherit',
    });
    disabledApp = createApp({ config: testConfig });
    database = (disabledApp as unknown as { db: Database }).db;
    enabledApp = createApp({
      config: testConfig,
      db: database,
      labInterpretationProvider: { generate },
    });
    await disabledApp.ready();
    await enabledApp.ready();
  }, 120_000);

  beforeEach(async () => {
    generate.mockReset();
    await database?.pool.query('truncate users restart identity cascade;');
  });

  afterAll(async () => {
    await enabledApp?.close();
    await disabledApp?.close();
    await adminPool?.query(`drop database if exists "${databaseName}";`);
    await adminPool?.end();
  });

  const register = async (email: string): Promise<Identity> => {
    const response = await enabledApp!.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: {
        email,
        password: 'StrongPass123!',
        displayName: 'Labs User',
        deviceName: 'Test iPhone',
        platform: 'ios',
        appVersion: '1.0.0',
      },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as AuthBody;
    return { userId: body.user.id, accessToken: body.accessToken };
  };

  const seedConfirmedPanel = async (userId: string) => {
    const documentId = randomUUID();
    const draftId = randomUUID();
    const collectedAt = new Date('2026-08-01T12:00:00.000Z');
    await database!.db.insert(labDocuments).values({
      id: documentId,
      userId,
      status: 'confirmed',
      originalFileName: 'panel.pdf',
      mediaType: 'application/pdf',
      declaredByteSize: 100,
      objectKey: `private/labs/v1/${userId}/${documentId}/panel.pdf`,
      collectedAt,
      confirmedAt: new Date('2026-08-01T12:01:00.000Z'),
    });
    await database!.db.insert(labResultDrafts).values({
      id: draftId,
      documentId,
      sourceIndex: 0,
      sourceLabel: 'Glucose',
      sourceValue: 5,
      sourceUnit: 'mmol/L',
      referenceLow: 3.9,
      referenceHigh: 5.5,
      referenceUnit: 'mmol/L',
      markerConfidence: 1,
      valueConfidence: 1,
      unitConfidence: 1,
      referenceIntervalConfidence: 1,
      normalizedMarkerId: 'glucose',
      normalizedValue: 5,
      normalizedUnit: 'mmol/L',
      semanticState: 'in_range',
      reviewState: 'accepted',
    });
    await database!.db.insert(labResults).values({
      userId,
      documentId,
      sourceDraftId: draftId,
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
    });
    return documentId;
  };

  it('fails closed when no interpretation provider is configured', async () => {
    const owner = await register(`owner-${randomUUID()}@example.com`);
    const documentId = await seedConfirmedPanel(owner.userId);
    const response = await disabledApp!.inject({
      method: 'POST',
      url: `/v1/labs/documents/${documentId}/interpretation`,
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });

    expect(response.statusCode).toBe(503);
    expect(generate).not.toHaveBeenCalled();
  });

  it('returns validated structured output and records successful audit metadata', async () => {
    const owner = await register(`owner-${randomUUID()}@example.com`);
    const documentId = await seedConfirmedPanel(owner.userId);
    generate.mockResolvedValue({
      provider: 'test-provider',
      model: 'test-model',
      latencyMs: 12,
      usage: { inputTokens: 90, outputTokens: 20 },
      output: {
        version: 1,
        provider: 'test-provider',
        model: 'test-model',
        findings: [
          {
            kind: 'reference_context',
            markerIds: ['glucose'],
            summary:
              'Glucose is represented using the confirmed panel reference context.',
            confidence: 0.9,
            sourceDocumentIds: [documentId],
            sourceMarkerIds: ['glucose'],
          },
        ],
      },
    });

    const response = await enabledApp!.inject({
      method: 'POST',
      url: `/v1/labs/documents/${documentId}/interpretation`,
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      interpretation: {
        contextVersion: 1,
        output: {
          provider: 'test-provider',
          model: 'test-model',
          findings: [{ markerIds: ['glucose'] }],
        },
      },
    });

    const runs = await database!.db
      .select()
      .from(labInterpretationRuns)
      .where(eq(labInterpretationRuns.userId, owner.userId));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      documentId,
      status: 'succeeded',
      provider: 'test-provider',
      model: 'test-model',
      findingCount: 1,
      inputMarkerCount: 1,
      latencyMs: 12,
      inputTokens: 90,
      outputTokens: 20,
    });
  });

  it('rejects cross-owner documents before provider execution or audit creation', async () => {
    const owner = await register(`owner-${randomUUID()}@example.com`);
    const other = await register(`other-${randomUUID()}@example.com`);
    const documentId = await seedConfirmedPanel(other.userId);

    const response = await enabledApp!.inject({
      method: 'POST',
      url: `/v1/labs/documents/${documentId}/interpretation`,
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    expect(response.statusCode).toBe(404);
    expect(generate).not.toHaveBeenCalled();
    const runs = await database!.db
      .select()
      .from(labInterpretationRuns)
      .where(eq(labInterpretationRuns.userId, owner.userId));
    expect(runs).toHaveLength(0);
  });
});
